#!/usr/bin/env python3
"""SSH ProxyCommand: bind an IPv4 TCP socket to a physical macOS interface.

Usage: ssh -o 'ProxyCommand=python3 scripts/ssh-direct-macos.py en0 %h %p' host
Fails closed if binding/connecting fails; never retries through a proxy or TUN.
IP_BOUND_IF=25 is defined by Apple's bsd/netinet/in.h. No credentials are read.
"""
import ipaddress
import os
import select
import socket
import sys


def main():
    if sys.platform != "darwin" or len(sys.argv) != 4:
        raise SystemExit("requires macOS: interface IPv4-address port")
    interface, host, port = sys.argv[1:]
    if not interface.startswith("en"):
        raise SystemExit("requires a physical en* interface")
    ipaddress.IPv4Address(host)
    index = socket.if_nametoindex(interface)
    with socket.socket(socket.AF_INET, socket.SOCK_STREAM) as connection:
        connection.setsockopt(socket.IPPROTO_IP, 25, index)
        connection.settimeout(15)
        connection.connect((host, int(port)))
        if connection.getsockopt(socket.IPPROTO_IP, 25) != index:
            raise SystemExit("interface binding verification failed")
        connection.settimeout(None)
        readers = [connection, sys.stdin.buffer]
        while readers:
            ready, _, _ = select.select(readers, [], [])
            for source in ready:
                if source is connection:
                    data = connection.recv(65536)
                    if not data:
                        return
                    sys.stdout.buffer.write(data)
                    sys.stdout.buffer.flush()
                else:
                    data = os.read(sys.stdin.fileno(), 65536)
                    if not data:
                        connection.shutdown(socket.SHUT_WR)
                        readers.remove(source)
                    else:
                        connection.sendall(data)


if __name__ == "__main__":
    try:
        main()
    except (OSError, ValueError) as error:
        print(f"direct connection failed: {error}", file=sys.stderr)
        sys.exit(1)
