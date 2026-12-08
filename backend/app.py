"""Launch the ContractIQ Gradio Server API on Hugging Face Spaces."""

import os
import threading

# ZeroGPU requires `spaces` to initialize before PyTorch/CUDA is imported.
# Hugging Face installs this package in Spaces; keep local development optional.
try:
    import spaces  # noqa: F401
except ImportError:
    pass

from main import app as api_app


if __name__ == "__main__":
    # main.app is a gradio.Server (FastAPI subclass) with the ContractIQ
    # routes already registered. Launch it directly so the API routes remain
    # reachable through the Hugging Face Space proxy.
    api_app.launch(
        server_name="0.0.0.0",
        server_port=int(os.environ.get("PORT", "7860")),
        prevent_thread_lock=True,
        trusted_origins=["https://contract-iq-xi.vercel.app"],
    )
    # Keep the Space process alive after Gradio starts its server and proxy.
    threading.Event().wait()
