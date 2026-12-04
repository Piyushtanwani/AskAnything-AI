import asyncio
import os
import unittest
from unittest.mock import patch

from fastapi.testclient import TestClient

import main


class TestAskAnythingApp(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.client = TestClient(main.app)

    def test_health_endpoint(self) -> None:
        resp = self.client.get("/health")
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.json(), {"status": "ok", "app": "AskAnything"})

    def test_frontend_and_static_assets_served(self) -> None:
        index_resp = self.client.get("/")
        self.assertEqual(index_resp.status_code, 200)
        self.assertIn("AskAnything", index_resp.text)

        css_resp = self.client.get("/static/css/style.css")
        self.assertEqual(css_resp.status_code, 200)

        js_resp = self.client.get("/static/js/script.js")
        self.assertEqual(js_resp.status_code, 200)

    def test_chat_validation_errors(self) -> None:
        # Empty messages list
        r1 = self.client.post("/chat", json={"messages": []})
        self.assertEqual(r1.status_code, 422)

        # Invalid role
        r2 = self.client.post(
            "/chat", json={"messages": [{"role": "system", "content": "hi"}]}
        )
        self.assertEqual(r2.status_code, 422)

        # Blank content
        r3 = self.client.post(
            "/chat", json={"messages": [{"role": "user", "content": "   "}]}
        )
        self.assertEqual(r3.status_code, 422)

        # Exceeds max message length
        r4 = self.client.post(
            "/chat",
            json={"messages": [{"role": "user", "content": "a" * 4001}]},
        )
        self.assertEqual(r4.status_code, 422)

        # Last message not user
        r5 = self.client.post(
            "/chat",
            json={
                "messages": [
                    {"role": "user", "content": "Hi"},
                    {"role": "assistant", "content": "Hello"},
                ]
            },
        )
        self.assertEqual(r5.status_code, 422)

        # Too many messages
        too_many = [
            {"role": "user" if i % 2 == 0 else "assistant", "content": f"msg {i}"}
            for i in range(51)
        ]
        r6 = self.client.post("/chat", json={"messages": too_many})
        self.assertEqual(r6.status_code, 422)

    def test_chat_missing_api_key(self) -> None:
        with patch.dict(os.environ, {"GEMINI_API_KEY": "your_gemini_api_key_here"}):
            resp = self.client.post(
                "/chat", json={"messages": [{"role": "user", "content": "Hello"}]}
            )
        self.assertEqual(resp.status_code, 503)
        self.assertIn("not configured", resp.json()["detail"])

    def test_chat_success_with_context(self) -> None:
        with (
            patch.dict(os.environ, {"GEMINI_API_KEY": "fake-test-key"}),
            patch("main._generate_reply_sync", return_value="Python is versatile.") as mock_gen,
        ):
            resp = self.client.post(
                "/chat",
                json={
                    "messages": [
                        {"role": "user", "content": "What is Python?"},
                        {"role": "assistant", "content": "A programming language."},
                        {"role": "user", "content": "What are its advantages?"},
                    ]
                },
            )
        self.assertEqual(resp.status_code, 200)
        self.assertEqual(resp.json(), {"reply": "Python is versatile."})
        called_contents = mock_gen.call_args[0][1]
        self.assertEqual(len(called_contents), 3)
        self.assertEqual(called_contents[1].role, "model")

    def test_chat_empty_ai_response(self) -> None:
        with (
            patch.dict(os.environ, {"GEMINI_API_KEY": "fake-test-key"}),
            patch("main._generate_reply_sync", return_value=""),
        ):
            resp = self.client.post(
                "/chat", json={"messages": [{"role": "user", "content": "Hello"}]}
            )
        self.assertEqual(resp.status_code, 502)
        self.assertIn("empty response", resp.json()["detail"])

    def test_chat_timeout(self) -> None:
        async def raise_timeout(*_args, **_kwargs):
            raise asyncio.TimeoutError()

        with (
            patch.dict(os.environ, {"GEMINI_API_KEY": "fake-test-key"}),
            patch("main.asyncio.wait_for", side_effect=raise_timeout),
        ):
            resp = self.client.post(
                "/chat", json={"messages": [{"role": "user", "content": "Hello"}]}
            )
        self.assertEqual(resp.status_code, 504)
        self.assertIn("timed out", resp.json()["detail"])


if __name__ == "__main__":
    unittest.main()
