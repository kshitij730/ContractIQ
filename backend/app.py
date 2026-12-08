"""Launch the FastAPI backend inside a Hugging Face Gradio Space."""

import os

import gradio as gr
import uvicorn

from main import app as fastapi_app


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


space_app = gr.mount_gradio_app(fastapi_app, space_ui, path="/")

if __name__ == "__main__":
    uvicorn.run(
        space_app,
        host="0.0.0.0",
        port=int(os.environ.get("PORT", "7860")),
    )

