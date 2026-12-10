#!/usr/bin/env python3
"""
SkyBound LAN Multiplayer Server
Zero-dependency HTTP + RFC 6455 WebSocket server on a single port.

Usage:
  python server.py --host 0.0.0.0 --port 8125
"""

import argparse
import base64
import hashlib
import http.server
import json
import os
import socket
import struct
import threading
import time
import uuid

WS_GUID = "258EAFA5-E914-47DA-95CA-C5AB0DC85B11"

clients_lock = threading.Lock()
clients = {}  # client_id -> dict(id, sock, write_lock, info, state, last_seen)


def get_lan_ips():
    ips = set()
    try:
        with socket.socket(socket.AF_INET, socket.SOCK_DGRAM) as s:
            s.connect(("8.8.8.8", 80))
            ips.add(s.getsockname()[0])
    except OSError:
        pass
    try:
        hostname = socket.gethostname()
        for res in socket.getaddrinfo(hostname, None, socket.AF_INET):
            ip = res[4][0]
            if not ip.startswith("127."):
                ips.add(ip)
    except OSError:
        pass
    return sorted(ips)


def recv_exact(sock, n):
    buf = bytearray()
    while len(buf) < n:
        chunk = sock.recv(n - len(buf))
        if not chunk:
            return None
        buf.extend(chunk)
    return bytes(buf)


def build_ws_frame(payload_bytes, opcode=0x1):
    length = len(payload_bytes)
    header = bytearray([0x80 | (opcode & 0x0F)])
    if length < 126:
        header.append(length)
    elif length <= 0xFFFF:
        header.append(126)
        header.extend(struct.pack("!H", length))
    else:
        header.append(127)
        header.extend(struct.pack("!Q", length))
    return bytes(header) + payload_bytes


def send_ws_json(client, payload_obj):
    raw = json.dumps(payload_obj, separators=(",", ":")).encode("utf-8")
    frame = build_ws_frame(raw, opcode=0x1)
    with client["write_lock"]:
        client["sock"].sendall(frame)


def broadcast_json(payload_obj, exclude_id=None):
    raw = json.dumps(payload_obj, separators=(",", ":")).encode("utf-8")
    frame = build_ws_frame(raw, opcode=0x1)
    dead = []
    with clients_lock:
        targets = list(clients.values())
    for client in targets:
        if exclude_id and client["id"] == exclude_id:
            continue
        try:
            with client["write_lock"]:
                client["sock"].sendall(frame)
        except OSError:
            dead.append(client["id"])
    for cid in dead:
        remove_client(cid)


def remove_client(client_id):
    removed = None
    with clients_lock:
        removed = clients.pop(client_id, None)
    if removed:
        try:
            removed["sock"].close()
        except OSError:
            pass
        broadcast_json({"type": "player_left", "id": client_id})


def snapshot_loop():
    while True:
        time.sleep(0.04)  # 25 Hz
        with clients_lock:
            if len(clients) < 2:
                continue
            players = []
            for c in clients.values():
                if c["state"] is not None:
                    players.append(c["state"])
            targets = list(clients.values())

        if not players:
            continue

        raw = json.dumps({"type": "snapshot", "players": players}, separators=(",", ":")).encode("utf-8")
        frame = build_ws_frame(raw, opcode=0x1)
        dead = []
        for client in targets:
            try:
                with client["write_lock"]:
                    client["sock"].sendall(frame)
            except OSError:
                dead.append(client["id"])
        for cid in dead:
            remove_client(cid)


class SkyBoundHandler(http.server.SimpleHTTPRequestHandler):
    extensions_map = {
        **http.server.SimpleHTTPRequestHandler.extensions_map,
        ".js": "application/javascript; charset=utf-8",
        ".mjs": "application/javascript; charset=utf-8",
        ".css": "text/css; charset=utf-8",
        ".html": "text/html; charset=utf-8",
        ".json": "application/json; charset=utf-8",
        ".png": "image/png",
        ".svg": "image/svg+xml",
    }

    def log_message(self, format, *args):
        # Quiet routine asset logs; only log unexpected issues or WS events
        pass

    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()

    def do_GET(self):
        if self.path.split("?", 1)[0] == "/ws" and self.headers.get("Upgrade", "").lower() == "websocket":
            self.handle_websocket()
            return
        try:
            super().do_GET()
        except (BrokenPipeError, ConnectionResetError, ConnectionAbortedError):
            pass

    def handle_websocket(self):
        key = self.headers.get("Sec-WebSocket-Key")
        if not key:
            self.send_error(400, "Missing Sec-WebSocket-Key")
            return

        accept = base64.b64encode(hashlib.sha1((key.strip() + WS_GUID).encode("utf-8")).digest()).decode("ascii")
        self.send_response(101, "Switching Protocols")
        self.send_header("Upgrade", "websocket")
        self.send_header("Connection", "Upgrade")
        self.send_header("Sec-WebSocket-Accept", accept)
        self.end_headers()

        client_id = uuid.uuid4().hex[:10]
        sock = self.connection
        sock.settimeout(None)
        try:
            sock.setsockopt(socket.IPPROTO_TCP, socket.TCP_NODELAY, 1)
        except OSError:
            pass

        client = {
            "id": client_id,
            "sock": sock,
            "write_lock": threading.Lock(),
            "username": "Pilot",
            "aircraftType": "cessna",
            "airportId": "KSKY",
            "state": None,
            "last_seen": time.time(),
        }

        with clients_lock:
            existing = [c["state"] for c in clients.values() if c["state"] is not None]
            clients[client_id] = client

        try:
            send_ws_json(client, {"type": "welcome", "id": client_id, "players": existing})
        except OSError:
            remove_client(client_id)
            return

        frag_buf = bytearray()
        try:
            while True:
                head = recv_exact(sock, 2)
                if not head:
                    break
                b1, b2 = head[0], head[1]
                fin = bool(b1 & 0x80)
                opcode = b1 & 0x0F
                masked = bool(b2 & 0x80)
                length = b2 & 0x7F

                if length == 126:
                    ext = recv_exact(sock, 2)
                    if not ext:
                        break
                    length = struct.unpack("!H", ext)[0]
                elif length == 127:
                    ext = recv_exact(sock, 8)
                    if not ext:
                        break
                    length = struct.unpack("!Q", ext)[0]

                if length > 1024 * 1024:
                    break

                mask_key = recv_exact(sock, 4) if masked else None
                if masked and not mask_key:
                    break

                payload = recv_exact(sock, length) if length > 0 else b""
                if payload is None:
                    break

                if masked:
                    payload = bytes(payload[i] ^ mask_key[i & 3] for i in range(length))

                if opcode == 0x8:  # Close
                    try:
                        with client["write_lock"]:
                            sock.sendall(build_ws_frame(b"", opcode=0x8))
                    except OSError:
                        pass
                    break
                if opcode == 0x9:  # Ping
                    try:
                        with client["write_lock"]:
                            sock.sendall(build_ws_frame(payload, opcode=0xA))
                    except OSError:
                        break
                    continue
                if opcode == 0xA:  # Pong
                    continue

                if opcode in (0x1, 0x0):
                    frag_buf.extend(payload)
                    if not fin:
                        continue
                    msg_text = frag_buf.decode("utf-8", errors="replace")
                    frag_buf.clear()
                    self.process_ws_message(client, msg_text)
        except (OSError, ValueError):
            pass
        finally:
            remove_client(client_id)

    def process_ws_message(self, client, msg_text):
        try:
            data = json.loads(msg_text)
        except json.JSONDecodeError:
            return

        msg_type = data.get("type")
        if msg_type == "join":
            username = str(data.get("username") or "Pilot").strip()[:18] or "Pilot"
            client["username"] = username
            client["aircraftType"] = str(data.get("aircraftType") or "cessna")
            client["airportId"] = str(data.get("airportId") or "KSKY")
            client["last_seen"] = time.time()
        elif msg_type == "state":
            username = str(data.get("username") or client["username"]).strip()[:18] or "Pilot"
            client["username"] = username
            client["aircraftType"] = str(data.get("aircraftType") or client["aircraftType"])
            client["last_seen"] = time.time()
            client["state"] = {
                "id": client["id"],
                "username": username,
                "aircraftType": client["aircraftType"],
                "inHangar": bool(data.get("inHangar", False)),
                "x": float(data.get("x", 0.0)),
                "y": float(data.get("y", 0.0)),
                "z": float(data.get("z", 0.0)),
                "qx": float(data.get("qx", 0.0)),
                "qy": float(data.get("qy", 0.0)),
                "qz": float(data.get("qz", 0.0)),
                "qw": float(data.get("qw", 1.0)),
                "vx": float(data.get("vx", 0.0)),
                "vy": float(data.get("vy", 0.0)),
                "vz": float(data.get("vz", 0.0)),
                "airspeedKnots": int(data.get("airspeedKnots", 0)),
                "headingDeg": int(data.get("headingDeg", 360)),
                "altitudeFeet": int(data.get("altitudeFeet", 0)),
                "throttle": float(data.get("throttle", 0.0)),
                "engineOn": bool(data.get("engineOn", False)),
                "flapAngle": float(data.get("flapAngle", 0.0)),
                "gearDeploy": float(data.get("gearDeploy", 1.0)),
                "vtolInput": float(data.get("vtolInput", 0.0)),
                "crashed": bool(data.get("crashed", False)),
                "sinking": bool(data.get("sinking", False)),
                "leftWingClipped": bool(data.get("leftWingClipped", False)),
                "rightWingClipped": bool(data.get("rightWingClipped", False)),
                "leftTailClipped": bool(data.get("leftTailClipped", False)),
                "rightTailClipped": bool(data.get("rightTailClipped", False)),
                "vTailClipped": bool(data.get("vTailClipped", False)),
            }


def main():
    parser = argparse.ArgumentParser(description="SkyBound LAN Multiplayer Server")
    parser.add_argument("--host", default="0.0.0.0", help="Bind address (default: 0.0.0.0 for LAN)")
    parser.add_argument("--port", type=int, default=8125, help="Port (default: 8125)")
    args = parser.parse_args()

    os.chdir(os.path.dirname(os.path.abspath(__file__)))

    t = threading.Thread(target=snapshot_loop, daemon=True)
    t.start()

    http.server.ThreadingHTTPServer.allow_reuse_address = True
    server = http.server.ThreadingHTTPServer((args.host, args.port), SkyBoundHandler)

    print("SkyBound LAN Multiplayer Server running!", flush=True)
    print(f"  Local: http://127.0.0.1:{args.port}", flush=True)
    for ip in get_lan_ips():
        print(f"  LAN:   http://{ip}:{args.port}", flush=True)
    print("Share a LAN URL with other devices on your network. Press Ctrl+C to stop.", flush=True)

    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nShutting down server...")
        server.shutdown()


if __name__ == "__main__":
    main()
