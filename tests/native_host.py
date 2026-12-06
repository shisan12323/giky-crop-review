from http.client import HTTPConnection
import json
import os
from pathlib import Path
import secrets
import signal
import subprocess
import sys
import time
import zipfile


def run(app_path, plugin_zip):
    home = Path(os.environ["HOME"])
    settings = home / "app"
    settings.mkdir()
    name = "@shisan12323/giky-crop-review"
    plugin_path = home / ".openpen/plugins" / name
    plugin_path.mkdir(parents=True)
    with zipfile.ZipFile(plugin_zip) as zip_file:
        assert {file.filename for file in zip_file.infolist() if not file.is_dir()} == {
            "plugin.json", "dist/renderer.js", "dist/renderer.js.map",
        }
        zip_file.extractall(plugin_path)

    port = 17641
    api_key = "opk_" + secrets.token_urlsafe(24)
    config = {"configVersion": 1, "mcp": {
        "enabled": True, "apiKey": api_key, "readOnly": True,
        "exposeAll": False, "enabledPlugins": [name],
    }}
    fd = os.open(settings / "config.json", os.O_CREAT | os.O_EXCL | os.O_WRONLY, 0o600)
    with os.fdopen(fd, "w") as config_file:
        json.dump(config, config_file)

    env = {**os.environ, "OPENPEN_USER_DATA_DIR": str(settings), "OPENPEN_MCP_PORT": str(port),
           "OPENPEN_BUNDLED_PLUGINS_DIR": ""}
    endpoint_headers = {"Authorization": "Bearer " + api_key, "Content-Type": "application/json",
                        "Accept": "application/json, text/event-stream"}

    def rpc(method, params=None, message_id=None):
        payload = {"jsonrpc": "2.0", "method": method}
        if params is not None:
            payload["params"] = params
        if message_id is not None:
            payload["id"] = message_id
        connection = HTTPConnection("127.0.0.1", port, timeout=5)
        try:
            connection.request("POST", "/mcp", json.dumps(payload), endpoint_headers)
            response = connection.getresponse()
            text = response.read().decode()
            assert response.status in (200, 202), f"HTTP {response.status}"
            session = response.getheader("mcp-session-id")
            if session:
                endpoint_headers["Mcp-Session-Id"] = session
            if "text/event-stream" in (response.getheader("content-type") or ""):
                text = next(line.removeprefix("data: ") for line in text.splitlines() if line.startswith("data: "))
            data = json.loads(text) if text else {}
            assert "error" not in data, data.get("error")
            return data.get("result")
        finally:
            connection.close()

    with (home / "app.log").open("w+") as log:
        process = subprocess.Popen([app_path], env=env, stdout=log, stderr=log, start_new_session=True)
        try:
            for _ in range(100):
                assert process.poll() is None, f"OpenPen exited with code {process.returncode}"
                try:
                    handshake = rpc("initialize", {
                        "protocolVersion": "2025-11-25", "capabilities": {},
                        "clientInfo": {"name": "Offline crop fixture", "version": "0.1.0"},
                    }, 1)
                    break
                except ConnectionRefusedError:
                    time.sleep(0.3)
            else:
                raise TimeoutError("OpenPen local MCP endpoint did not listen")
            assert "openpen" in handshake["serverInfo"]["name"].lower(), handshake["serverInfo"]
            endpoint_headers["MCP-Protocol-Version"] = handshake["protocolVersion"]
            rpc("notifications/initialized")

            tool_name = "shisan12323.giky-crop-review__review_center_crops"
            for counter in range(70):
                tools = rpc("tools/list", {}, 2 + counter)["tools"]
                matches = [tool for tool in tools if tool["name"] == tool_name]
                if matches:
                    assert len(matches) == 1 and matches[0]["annotations"]["readOnlyHint"] is True, matches
                    break
                time.sleep(0.25)
            else:
                raise AssertionError("Installed crop tool was not exposed")

            arguments = {
                "source": {"width": 1920, "height": 1080},
                "variants": [{"id": "square", "width": 1080, "height": 1080}],
                "regions": [{"id": "logo", "x": 390, "y": 40, "width": 100, "height": 45}],
            }
            success = rpc("tools/call", {"name": tool_name, "arguments": arguments}, 100)
            assert not success.get("isError"), success
            proof = success["structuredContent"]["variants"][0]["regions"][0]
            assert proof == {"id": "logo", "status": "clipped", "visiblePercent": 70}, proof
            arguments["regions"][0]["x"] = 1900
            failure = rpc("tools/call", {"name": tool_name, "arguments": arguments}, 101)
            assert failure["isError"] is True, failure
            assert "Next step:" in failure["content"][0]["text"], failure
            print("OpenPen 1.7.0 desktop registered the plugin in read-only mode; loopback MCP success and input error verified.")
        except Exception:
            log.seek(0)
            print("\n".join(log.read().replace(api_key, "[redacted]").splitlines()[-30:]), file=sys.stderr)
            raise
        finally:
            if process.poll() is None:
                os.killpg(process.pid, signal.SIGTERM)
                try:
                    process.wait(timeout=5)
                except subprocess.TimeoutExpired:
                    os.killpg(process.pid, signal.SIGKILL)
                    process.wait()


if __name__ == "__main__":
    run(*sys.argv[1:])
