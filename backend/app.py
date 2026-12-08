"""Start ContractIQ with Gradio's native Hugging Face Space lifecycle."""

import os

from main import app


if __name__ == "__main__":
    # Keep the Space process blocked after startup; Gradio's HMR wrapper can
    # otherwise return from launch and stop its Node proxy.
    app.launch(
        server_name="0.0.0.0",
        server_port=int(os.environ.get("PORT", "7860")),
        prevent_thread_lock=False,
    )
