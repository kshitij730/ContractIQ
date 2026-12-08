"""Start ContractIQ with Gradio's native Hugging Face Space lifecycle."""

from main import app


if __name__ == "__main__":
    # Gradio Server owns the single public listener and manages the Space lifecycle.
    app.launch()
