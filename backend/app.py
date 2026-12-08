"""Launch the FastAPI backend inside a Hugging Face Gradio Space."""

import os
from pathlib import Path

import gradio as gr
import uvicorn

from main import app as fastapi_app


def log_port_owner(port: int) -> None:
    """Log the process listening on a port in Linux containers, if any."""
    proc = Path("/proc")
    if not proc.is_dir():
        return

    target_port = f"{port:04X}"
    socket_inodes: set[str] = set()
    for table in (proc / "net" / "tcp", proc / "net" / "tcp6"):
        try:
            lines = table.read_text().splitlines()[1:]
        except OSError:
            continue
        for line in lines:
            fields = line.split()
            if len(fields) > 9 and fields[3] == "0A":
                if fields[1].rsplit(":", 1)[-1].upper() == target_port:
                    socket_inodes.add(fields[9])

    if not socket_inodes:
        print(f"Startup check: no process is listening on port {port}.", flush=True)
        return

    owners: set[tuple[str, str, str, str]] = set()
    for process_dir in proc.iterdir():
        if not process_dir.name.isdigit():
            continue
        try:
            pid = process_dir.name
            name = (process_dir / "comm").read_text().strip() or "unknown"
            executable = os.path.basename(os.readlink(process_dir / "exe"))
            argv = (process_dir / "cmdline").read_bytes().split(b"\0")
            argv = [arg.decode("utf-8", errors="replace") for arg in argv if arg]
            if len(argv) > 2 and argv[1] == "-m":
                entry = f"-m {argv[2]}"
            elif len(argv) > 1:
                entry = Path(argv[1]).name
            else:
                entry = "unknown"
            parent = "unknown"
            for status_line in (process_dir / "status").read_text().splitlines():
                if status_line.startswith("PPid:"):
                    parent = status_line.split(":", 1)[1].strip()
                    break

            for descriptor in (process_dir / "fd").iterdir():
                try:
                    target = os.readlink(descriptor)
                except OSError:
                    continue
                if target.startswith("socket:[") and target.endswith("]"):
                    if target[8:-1] in socket_inodes:
                        owners.add((pid, name, executable, f"{entry} (parent PID={parent})"))
        except OSError:
            continue

    if owners:
        for pid, name, executable, entry in sorted(owners):
            print(
                f"Startup check: port {port} is already listening; "
                f"PID={pid}, process={name}, executable={executable}, entry={entry}.",
                flush=True,
            )
    else:
        print(
            f"Startup check: port {port} is already listening, "
            "but its process owner could not be read.",
            flush=True,
        )


# The API's JSON root route would otherwise take precedence over Gradio's UI.
fastapi_app.router.routes = [
    route for route in fastapi_app.router.routes
    if getattr(route, "path", None) != "/"
]

with gr.Blocks(title="ContractIQ API") as space_ui:
    gr.Markdown(
        """
        # ContractIQ
        FastAPI service for contract review, semantic clause search, saved review history, and follow-up questions.

        **API status:** running  
        **Health check:** [`/health`](/health)  
        **Interactive API reference:** [`/docs`](/docs)

        The full ContractIQ workspace is available through the linked web frontend. This Space hosts its API.
        """
    )


# Hugging Face enables Gradio SSR, which starts a Node server on port 7860.\n# Uvicorn owns the Space port, so disable SSR to avoid the Node/Uvicorn bind conflict.\nspace_app = gr.mount_gradio_app(\n    fastapi_app, space_ui, path="/", ssr_mode=False\n)

if __name__ == "__main__":
    port = int(os.environ.get("PORT", "7860"))
    log_port_owner(port)
    uvicorn.run(
        space_app,
        host="0.0.0.0",
        port=port,
    )
