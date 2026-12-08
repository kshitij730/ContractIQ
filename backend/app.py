"""Start ContractIQ with Gradio's native Hugging Face Space lifecycle."""

import os
import threading

from main import app


if __name__ == "__main__":
    # Let Gradio initialize its server, then keep this script alive. The
    # Hugging Face hot-reload runner uses interactive mode, in which Gradio
    # does not block the main thread and otherwise tears down the Node proxy.
    app.launch(
        server_name="0.0.0.0",
        server_port=int(os.environ.get("PORT", "7860")),
        prevent_thread_lock=True,
    )
    threading.Event().wait()
