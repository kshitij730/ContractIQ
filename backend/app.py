"""Start ContractIQ with Gradio's Hugging Face Space lifecycle."""

import os
import threading

# ZeroGPU requires `spaces` to initialize before PyTorch/CUDA is imported.
# Hugging Face installs this package in Spaces; keep local development optional.
try:
    import spaces  # noqa: F401
except ImportError:
    pass

import gradio as gr

from main import app as api_app


with gr.Blocks(title="ContractIQ API", mode="server") as demo:
    gr.Markdown(
        """
        # ContractIQ API
        Contract review and semantic search API.

        - [Health check](/health)
        - [API documentation](/docs)
        """
    )


if __name__ == "__main__":
    demo.launch(
        _app=api_app,
        server_name="0.0.0.0",
        server_port=int(os.environ.get("PORT", "7860")),
        prevent_thread_lock=True,
    )
    # The Space hot-reload runner uses interactive mode; keep the process alive
    # after Gradio has started its Python server and Node proxy.
    threading.Event().wait()
