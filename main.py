import asyncio
import logging
import os
from pathlib import Path
from typing import Literal

from dotenv import load_dotenv
from fastapi import FastAPI, HTTPException, Request
from fastapi.responses import FileResponse, JSONResponse
from fastapi.staticfiles import StaticFiles
from google import genai
from google.genai import types
from google.genai.errors import APIError
from pydantic import BaseModel, Field, field_validator

load_dotenv(override=True)

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
)
logger = logging.getLogger("askanything")

BASE_DIR = Path(__file__).resolve().parent
TEMPLATES_DIR = BASE_DIR / "templates"
STATIC_DIR = BASE_DIR / "static"

GEMINI_MODEL = (
    os.getenv("GEMINI_MODEL", "gemini-flash-lite-latest").strip()
    or "gemini-flash-lite-latest"
)
REQUEST_TIMEOUT_SECONDS = int(os.getenv("REQUEST_TIMEOUT_SECONDS", "45"))
MAX_CONTEXT_MESSAGES = int(os.getenv("MAX_CONTEXT_MESSAGES", "20"))
MAX_INPUT_MESSAGES = 50
MAX_MESSAGE_LENGTH = int(os.getenv("MAX_MESSAGE_LENGTH", "4000"))

SYSTEM_INSTRUCTION = (
    "You are AskAnything, a helpful, accurate, and concise AI assistant. "
    "Format responses clearly using Markdown when helpful (paragraphs, lists, and fenced code blocks). "
    "Maintain context from earlier messages in the conversation."
)

app = FastAPI(title="AskAnything", version="1.0.0")

if STATIC_DIR.exists():
    app.mount("/static", StaticFiles(directory=str(STATIC_DIR)), name="static")


class ChatMessage(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(..., min_length=1, max_length=MAX_MESSAGE_LENGTH)

    @field_validator("content")
    @classmethod
    def validate_content_not_blank(cls, value: str) -> str:
        stripped = value.strip()
        if not stripped:
            raise ValueError("Message content must not be empty.")
        if len(stripped) > MAX_MESSAGE_LENGTH:
            raise ValueError(
                f"Message content must not exceed {MAX_MESSAGE_LENGTH} characters."
            )
        return stripped


class ChatRequest(BaseModel):
    messages: list[ChatMessage] = Field(
        ..., min_length=1, max_length=MAX_INPUT_MESSAGES
    )

    @field_validator("messages")
    @classmethod
    def validate_last_message_is_user(
        cls, messages: list[ChatMessage]
    ) -> list[ChatMessage]:
        if messages[-1].role != "user":
            raise ValueError("The latest message must have role 'user'.")
        return messages


class ChatResponse(BaseModel):
    reply: str


def _get_api_key() -> str:
    api_key = os.getenv("GEMINI_API_KEY", "").strip().strip('"').strip("'")
    if not api_key or api_key == "your_gemini_api_key_here":
        raise HTTPException(
            status_code=503,
            detail="AI service is not configured. Please set a valid GEMINI_API_KEY on the server.",
        )
    return api_key


def _get_model_candidates() -> list[str]:
    configured = (
        os.getenv("GEMINI_MODEL", "gemini-flash-lite-latest")
        .strip()
        .strip('"')
        .strip("'")
        or "gemini-flash-lite-latest"
    )
    candidates = [configured, "gemini-flash-lite-latest", "gemini-2.5-flash-lite"]
    # Preserve order while deduplicating
    return list(dict.fromkeys(candidates))


def _build_gemini_contents(messages: list[ChatMessage]) -> list[types.Content]:
    # Limit conversation context sent to Gemini to the most recent messages.
    recent_messages = messages[-MAX_CONTEXT_MESSAGES:]
    contents: list[types.Content] = []
    for msg in recent_messages:
        gemini_role = "user" if msg.role == "user" else "model"
        contents.append(
            types.Content(
                role=gemini_role,
                parts=[types.Part.from_text(text=msg.content)],
            )
        )
    return contents


def _generate_reply_sync(api_key: str, contents: list[types.Content]) -> str:
    client = genai.Client(
        api_key=api_key,
        http_options=types.HttpOptions(api_version="v1beta"),
    )
    last_not_found_error: APIError | None = None
    for model_name in _get_model_candidates():
        try:
            response = client.models.generate_content(
                model=model_name,
                contents=contents,
                config=types.GenerateContentConfig(
                    system_instruction=SYSTEM_INSTRUCTION,
                    max_output_tokens=8192,
                ),
            )
            return (response.text or "").strip()
        except APIError as exc:
            if getattr(exc, "code", None) == 404:
                logger.warning("Model %s returned 404; trying fallback if available.", model_name)
                last_not_found_error = exc
                continue
            raise

    assert last_not_found_error is not None
    raise last_not_found_error


@app.exception_handler(HTTPException)
async def http_exception_handler(_request: Request, exc: HTTPException) -> JSONResponse:
    return JSONResponse(status_code=exc.status_code, content={"detail": exc.detail})


@app.get("/")
async def serve_frontend() -> FileResponse:
    index_path = TEMPLATES_DIR / "index.html"
    if not index_path.exists():
        raise HTTPException(status_code=404, detail="Frontend template not found.")
    return FileResponse(str(index_path), media_type="text/html")


@app.get("/health")
async def health_check() -> dict[str, str]:
    return {"status": "ok", "app": "AskAnything"}


@app.post("/chat", response_model=ChatResponse)
async def chat_endpoint(payload: ChatRequest) -> ChatResponse:
    api_key = _get_api_key()
    contents = _build_gemini_contents(payload.messages)

    try:
        reply_text = await asyncio.wait_for(
            asyncio.to_thread(_generate_reply_sync, api_key, contents),
            timeout=REQUEST_TIMEOUT_SECONDS,
        )
    except asyncio.TimeoutError:
        logger.warning("Gemini API request timed out after %ss", REQUEST_TIMEOUT_SECONDS)
        raise HTTPException(
            status_code=504,
            detail="The AI service timed out while generating a response. Please try again.",
        )
    except APIError as exc:
        status_code = getattr(exc, "code", None)
        logger.error("Gemini APIError (status=%s): %s", status_code, type(exc).__name__)
        if status_code in (400, 401, 403):
            raise HTTPException(
                status_code=502,
                detail="AI service authentication or configuration error. Please verify the server API key.",
            )
        if status_code == 404:
            raise HTTPException(
                status_code=502,
                detail="Configured AI model was not found. Please check GEMINI_MODEL on the server.",
            )
        if status_code == 429:
            raise HTTPException(
                status_code=429,
                detail="AI service rate limit reached. Please wait a moment and try again.",
            )
        if status_code == 503:
            raise HTTPException(
                status_code=503,
                detail="AI service is temporarily busy. Please try again in a moment.",
            )
        raise HTTPException(
            status_code=502,
            detail="The AI service encountered an error. Please try again shortly.",
        )
    except HTTPException:
        raise
    except Exception as exc:
        logger.exception("Unexpected error during chat generation: %s", type(exc).__name__)
        raise HTTPException(
            status_code=500,
            detail="An unexpected server error occurred. Please try again.",
        )

    if not reply_text:
        raise HTTPException(
            status_code=502,
            detail="The AI service returned an empty response. Please try again.",
        )

    return ChatResponse(reply=reply_text)


if __name__ == "__main__":
    import uvicorn

    port = int(os.getenv("PORT", "8000"))
    uvicorn.run("main:app", host="0.0.0.0", port=port, reload=True)
