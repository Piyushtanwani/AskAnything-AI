# AskAnything AI Chat Assistant

A full-stack ChatGPT/Claude-style AI chat application built with **Python**, **FastAPI**, **HTML5**, **CSS3**, **JavaScript (ES6+)**, and the **Google Gemini API**.

## Features

- **Real AI Responses**: Powered by the official `google-genai` Python SDK.
- **Conversation Context**: Sends recent conversation history to Gemini so follow-up questions work naturally.
- **Browser Persistence**: Saves multiple conversations in `localStorage` across page refreshes.
- **Safe Markdown & Code Blocks**: Renders headings, lists, blockquotes, links, inline code, and fenced code blocks with copy buttons while escaping HTML to prevent XSS.
- **Loading & Error Handling**: Displays a live `Thinking / Generating response...` indicator, prevents duplicate submissions, preserves user messages on error, and provides a one-click **Retry** button.
- **Responsive Design**: Works across desktop, laptop, tablet, and mobile screens with a collapsible sidebar drawer.
- **Security**: Stores `GEMINI_API_KEY` in `.env`, validates all requests with Pydantic, and never exposes API keys to the frontend.

## Project Structure

```
AskAnything/
├── main.py
├── requirements.txt
├── .env.example
├── .env
├── .gitignore
├── README.md
├── templates/
│   └── index.html
└── static/
    ├── css/
    │   └── style.css
    ├── js/
    │   └── script.js
    └── assets/
```

## Setup & Local Run

1. Install dependencies:
   ```bash
   pip install -r requirements.txt
   ```

2. Configure your environment variables in `.env`:
   ```env
   GEMINI_API_KEY=your_actual_gemini_api_key
   GEMINI_MODEL=gemini-flash-lite-latest
   ```

3. Start the server:
   ```bash
   uvicorn main:app --reload
   ```

4. Open `http://localhost:8000` in your browser.

## API Endpoints

- `GET /` — Serves the AskAnything chat interface.
- `GET /health` — Returns `{ "status": "ok", "app": "AskAnything" }`.
- `POST /chat` — Accepts `{ "messages": [{ "role": "user" | "assistant", "content": "..." }] }` and returns `{ "reply": "..." }`.

## Deployment (Vercel)

1. Push your repository to GitHub (ensure `.env` is ignored via `.gitignore`).
2. Import the project in the [Vercel Dashboard](https://vercel.com/).
3. Vercel automatically detects the FastAPI entrypoint (`app` in `main.py`) and installs dependencies from `requirements.txt`.
4. Add your environment variables in **Project Settings → Environment Variables**:
   - `GEMINI_API_KEY`
   - `GEMINI_MODEL` (`gemini-flash-lite-latest`)
5. Deploy and verify `GET /health` returns `{"status":"ok","app":"AskAnything"}`.
