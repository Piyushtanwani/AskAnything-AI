(() => {
  const STORAGE_KEY = "askanything_conversations_v1";
  const ACTIVE_ID_KEY = "askanything_active_chat_v1";
  const THEME_KEY = "askanything_theme_v1";
  const MAX_MESSAGE_LENGTH = 4000;
  const CLIENT_TIMEOUT_MS = 50000;

  const STARTER_PROMPTS = [
    "Explain how REST APIs work in simple terms",
    "Write a Python function to check if a word is a palindrome",
    "Give me 5 productivity tips for studying effectively",
    "Compare SQL and NoSQL databases with examples",
  ];

  // DOM elements
  const sidebar = document.getElementById("sidebar");
  const sidebarBackdrop = document.getElementById("sidebarBackdrop");
  const openSidebarBtn = document.getElementById("openSidebarBtn");
  const closeSidebarBtn = document.getElementById("closeSidebarBtn");
  const newChatBtn = document.getElementById("newChatBtn");
  const headerNewChatBtn = document.getElementById("headerNewChatBtn");
  const clearHistoryBtn = document.getElementById("clearHistoryBtn");
  const chatHistoryList = document.getElementById("chatHistoryList");
  const chatTitle = document.getElementById("chatTitle");
  const chatMessages = document.getElementById("chatMessages");
  const chatForm = document.getElementById("chatForm");
  const messageInput = document.getElementById("messageInput");
  const sendBtn = document.getElementById("sendBtn");
  const charCounter = document.getElementById("charCounter");
  const validationBanner = document.getElementById("validationBanner");
  const themeToggleBtn = document.getElementById("themeToggleBtn");
  const themeIcon = document.getElementById("themeIcon");
  const themeLabel = document.getElementById("themeLabel");

  const ICON_COPY =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><rect x="9" y="9" width="13" height="13" rx="2" ry="2"></rect><path d="M5 15H4a2 2 0 0 1-2-2V4a2 2 0 0 1 2-2h9a2 2 0 0 1 2 2v1"></path></svg>';
  const ICON_CHECK =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="20 6 9 17 4 12"></polyline></svg>';
  const ICON_EDIT =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M11 4H4a2 2 0 0 0-2 2v14a2 2 0 0 0 2 2h14a2 2 0 0 0 2-2v-7"></path><path d="M18.5 2.5a2.121 2.121 0 0 1 3 3L12 15l-4 1 1-4 9.5-9.5z"></path></svg>';
  const ICON_REGEN =
    '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="23 4 23 10 17 10"></polyline><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"></path></svg>';

  // Application state
  let conversations = [];
  let activeConversationId = null;
  let isLoading = false;
  let lastError = null;
  let editingMessageIndex = null;
  let typingTimer = null;
  const TYPING_WORDS_PER_SECOND = 30;

  function generateId() {
    return `chat_${Date.now()}_${Math.random().toString(36).slice(2, 7)}`;
  }

  function saveState() {
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify({ conversations }));
      if (activeConversationId) {
        localStorage.setItem(ACTIVE_ID_KEY, activeConversationId);
      }
    } catch (err) {
      console.error("Failed to save state to localStorage:", err);
    }
  }

  function loadState() {
    try {
      const raw = localStorage.getItem(STORAGE_KEY);
      if (raw) {
        const parsed = JSON.parse(raw);
        if (parsed && Array.isArray(parsed.conversations)) {
          conversations = parsed.conversations.filter(
            (c) =>
              c &&
              typeof c.id === "string" &&
              typeof c.title === "string" &&
              Array.isArray(c.messages)
          );
        }
      }
      const savedActiveId = localStorage.getItem(ACTIVE_ID_KEY);
      if (
        savedActiveId &&
        conversations.some((c) => c.id === savedActiveId)
      ) {
        activeConversationId = savedActiveId;
      } else if (conversations.length > 0) {
        activeConversationId = conversations[0].id;
      }
    } catch (err) {
      console.error("Failed to load state from localStorage:", err);
      conversations = [];
      activeConversationId = null;
    }

    if (conversations.length === 0) {
      createNewConversation(false);
    }
  }

  function getActiveConversation() {
    return conversations.find((c) => c.id === activeConversationId) || null;
  }

  function createNewConversation(shouldRender = true) {
    if (isLoading) return;
    // Reuse an existing empty conversation if the current one has no messages
    const current = getActiveConversation();
    if (current && current.messages.length === 0) {
      closeMobileSidebar();
      messageInput.focus();
      return;
    }

    const newConv = {
      id: generateId(),
      title: "New Chat",
      messages: [],
    };
    conversations.unshift(newConv);
    activeConversationId = newConv.id;
    lastError = null;
    editingMessageIndex = null;
    saveState();

    if (shouldRender) {
      renderAll();
      closeMobileSidebar();
      messageInput.focus();
    }
  }

  function selectConversation(id) {
    if (isLoading) return;
    if (activeConversationId === id) {
      closeMobileSidebar();
      return;
    }
    activeConversationId = id;
    lastError = null;
    editingMessageIndex = null;
    saveState();
    renderAll();
    closeMobileSidebar();
  }

  function deleteConversation(id, event) {
    event.stopPropagation();
    if (isLoading) return;

    conversations = conversations.filter((c) => c.id !== id);
    if (activeConversationId === id) {
      activeConversationId =
        conversations.length > 0 ? conversations[0].id : null;
    }
    if (conversations.length === 0) {
      createNewConversation(false);
    }
    lastError = null;
    saveState();
    renderAll();
  }

  function clearAllHistory() {
    if (isLoading) return;
    if (conversations.length === 1 && conversations[0].messages.length === 0) {
      return;
    }
    conversations = [];
    activeConversationId = null;
    lastError = null;
    createNewConversation(false);
    saveState();
    renderAll();
  }

  // HTML escaping to prevent XSS
  function escapeHtml(text) {
    return text
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;")
      .replace(/"/g, "&quot;")
      .replace(/'/g, "&#39;");
  }

  function formatInlineMarkdown(escapedText) {
    // Inline code
    let html = escapedText.replace(/`([^`\n]+)`/g, "<code>$1</code>");
    // Bold
    html = html.replace(/\*\*([^*\n]+)\*\*/g, "<strong>$1</strong>");
    // Italic
    html = html.replace(/\*([^*\n]+)\*/g, "<em>$1</em>");
    // Safe http/https links only
    html = html.replace(
      /\[([^\]]+)\]\((https?:\/\/[^\s)]+)\)/g,
      '<a href="$2" target="_blank" rel="noopener noreferrer">$1</a>'
    );
    return html;
  }

  function splitTableRow(line) {
    let trimmed = line.trim();
    if (trimmed.startsWith("|")) trimmed = trimmed.slice(1);
    if (trimmed.endsWith("|")) trimmed = trimmed.slice(0, -1);
    return trimmed.split("|").map((cell) => cell.trim());
  }

  function isTableSeparatorRow(line) {
    const trimmed = line.trim();
    if (!trimmed.includes("|") && !trimmed.includes("-")) return false;
    const cells = splitTableRow(trimmed);
    return (
      cells.length >= 2 &&
      cells.every((cell) => /^:?-{3,}:?$/.test(cell))
    );
  }

  function getTableAlignments(separatorLine) {
    return splitTableRow(separatorLine).map((cell) => {
      const left = cell.startsWith(":");
      const right = cell.endsWith(":");
      if (left && right) return "center";
      if (right) return "right";
      return "left";
    });
  }

  function renderBlockMarkdown(rawText) {
    const escaped = escapeHtml(rawText);
    const lines = escaped.split(/\r?\n/);
    const output = [];
    let listType = null;

    const closeList = () => {
      if (listType) {
        output.push(`</${listType}>`);
        listType = null;
      }
    };

    for (let i = 0; i < lines.length; i++) {
      const trimmed = lines[i].trim();

      if (!trimmed) {
        closeList();
        continue;
      }

      if (/^(?:-{3,}|_{3,}|\*{3,})$/.test(trimmed)) {
        closeList();
        output.push("<hr />");
        continue;
      }

      // Markdown table detection: header line + separator line
      if (
        trimmed.includes("|") &&
        i + 1 < lines.length &&
        isTableSeparatorRow(lines[i + 1])
      ) {
        closeList();
        const headers = splitTableRow(trimmed);
        const alignments = getTableAlignments(lines[i + 1]);
        i += 2;

        let tableHtml = '<div class="table-wrapper"><table><thead><tr>';
        headers.forEach((h, colIdx) => {
          const align = alignments[colIdx] || "left";
          tableHtml += `<th style="text-align:${align}">${formatInlineMarkdown(
            h
          )}</th>`;
        });
        tableHtml += "</tr></thead><tbody>";

        while (i < lines.length && lines[i].trim().includes("|")) {
          const rowCells = splitTableRow(lines[i].trim());
          tableHtml += "<tr>";
          for (let colIdx = 0; colIdx < headers.length; colIdx++) {
            const align = alignments[colIdx] || "left";
            const cellText = rowCells[colIdx] !== undefined ? rowCells[colIdx] : "";
            tableHtml += `<td style="text-align:${align}">${formatInlineMarkdown(
              cellText
            )}</td>`;
          }
          tableHtml += "</tr>";
          i++;
        }
        i -= 1; // step back one so the for-loop increment lands on the next non-table line

        tableHtml += "</tbody></table></div>";
        output.push(tableHtml);
        continue;
      }

      const headingMatch = trimmed.match(/^(#{1,4})\s+(.+)$/);
      if (headingMatch) {
        closeList();
        const level = headingMatch[1].length;
        output.push(
          `<h${level}>${formatInlineMarkdown(headingMatch[2])}</h${level}>`
        );
        continue;
      }

      const quoteMatch = trimmed.match(/^&gt;\s?(.*)$/);
      if (quoteMatch) {
        closeList();
        output.push(
          `<blockquote>${formatInlineMarkdown(quoteMatch[1])}</blockquote>`
        );
        continue;
      }

      const ulMatch = trimmed.match(/^[-*]\s+(.+)$/);
      if (ulMatch) {
        if (listType !== "ul") {
          closeList();
          listType = "ul";
          output.push("<ul>");
        }
        output.push(`<li>${formatInlineMarkdown(ulMatch[1])}</li>`);
        continue;
      }

      const olMatch = trimmed.match(/^\d+\.\s+(.+)$/);
      if (olMatch) {
        if (listType !== "ol") {
          closeList();
          listType = "ol";
          output.push("<ol>");
        }
        output.push(`<li>${formatInlineMarkdown(olMatch[1])}</li>`);
        continue;
      }

      closeList();
      output.push(`<p>${formatInlineMarkdown(trimmed)}</p>`);
    }

    closeList();
    return output.join("");
  }

  // Safe Markdown renderer: splits fenced code blocks first, then formats text blocks
  function renderSafeMarkdown(markdown) {
    const codeFenceRegex = /```([a-zA-Z0-9_-]*)\n([\s\S]*?)```/g;
    const parts = [];
    let lastIndex = 0;
    let match;

    while ((match = codeFenceRegex.exec(markdown)) !== null) {
      if (match.index > lastIndex) {
        const textChunk = markdown.slice(lastIndex, match.index);
        parts.push(renderBlockMarkdown(textChunk));
      }

      const lang = escapeHtml(match[1] || "code");
      const code = escapeHtml(match[2].replace(/\n$/, ""));
      parts.push(
        `<div class="code-block-wrapper">` +
          `<div class="code-block-header">` +
          `<span>${lang}</span>` +
          `<button type="button" class="copy-code-btn">Copy</button>` +
          `</div>` +
          `<pre><code>${code}</code></pre>` +
          `</div>`
      );
      lastIndex = codeFenceRegex.lastIndex;
    }

    if (lastIndex < markdown.length) {
      parts.push(renderBlockMarkdown(markdown.slice(lastIndex)));
    }

    return parts.join("") || `<p>${escapeHtml(markdown)}</p>`;
  }

  function renderHistory() {
    chatHistoryList.innerHTML = "";
    for (const conv of conversations) {
      const li = document.createElement("li");
      li.className = `history-item${
        conv.id === activeConversationId ? " active" : ""
      }`;
      li.setAttribute("role", "button");
      li.setAttribute("tabindex", "0");

      const titleSpan = document.createElement("span");
      titleSpan.className = "history-item-title";
      titleSpan.textContent = conv.title || "New Chat";

      const delBtn = document.createElement("button");
      delBtn.type = "button";
      delBtn.className = "delete-chat-btn";
      delBtn.setAttribute("aria-label", `Delete ${conv.title}`);
      delBtn.textContent = "✕";
      delBtn.addEventListener("click", (e) => deleteConversation(conv.id, e));

      li.appendChild(titleSpan);
      li.appendChild(delBtn);

      li.addEventListener("click", () => selectConversation(conv.id));
      li.addEventListener("keydown", (e) => {
        if (e.key === "Enter" || e.key === " ") {
          e.preventDefault();
          selectConversation(conv.id);
        }
      });

      chatHistoryList.appendChild(li);
    }
  }

  function createWelcomeScreen() {
    const wrapper = document.createElement("div");
    wrapper.className = "welcome-screen";

    const badge = document.createElement("div");
    badge.className = "welcome-badge";
    badge.textContent = "✦";

    const heading = document.createElement("h2");
    heading.textContent = "How can I help you today?";

    const sub = document.createElement("p");
    sub.textContent =
      "Ask a question, brainstorm ideas, or get help with code. Your conversation is saved in this browser.";

    const promptsGrid = document.createElement("div");
    promptsGrid.className = "starter-prompts";

    for (const prompt of STARTER_PROMPTS) {
      const btn = document.createElement("button");
      btn.type = "button";
      btn.className = "starter-chip";
      btn.textContent = prompt;
      btn.addEventListener("click", () => {
        if (isLoading) return;
        messageInput.value = prompt;
        updateInputControls();
        sendMessage();
      });
      promptsGrid.appendChild(btn);
    }

    wrapper.appendChild(badge);
    wrapper.appendChild(heading);
    wrapper.appendChild(sub);
    wrapper.appendChild(promptsGrid);
    return wrapper;
  }

  function startEditUserMessage(index) {
    if (isLoading) return;
    editingMessageIndex = index;
    renderMessages();
  }

  function cancelEditUserMessage() {
    editingMessageIndex = null;
    renderMessages();
  }

  async function saveEditedUserMessage(index, newText) {
    if (isLoading) return;
    const trimmed = newText.trim();
    if (!trimmed) {
      showValidationError("Edited message cannot be empty.");
      return;
    }
    if (trimmed.length > MAX_MESSAGE_LENGTH) {
      showValidationError(
        `Message cannot exceed ${MAX_MESSAGE_LENGTH} characters.`
      );
      return;
    }

    clearValidationError();
    const conv = getActiveConversation();
    if (!conv || !conv.messages[index]) return;

    conv.messages[index].content = trimmed;
    conv.messages = conv.messages.slice(0, index + 1);
    if (index === 0) {
      conv.title =
        trimmed.length > 36 ? `${trimmed.slice(0, 36)}...` : trimmed;
    }
    editingMessageIndex = null;
    saveState();
    renderHistory();
    await executeChatRequest(conv);
  }

  function createMessageElement(msg, index, isLastAssistant) {
    const row = document.createElement("div");
    row.className = `message-row ${msg.role}`;

    if (msg.role === "user") {
      if (editingMessageIndex === index) {
        const editBox = document.createElement("div");
        editBox.className = "user-edit-box";

        const textarea = document.createElement("textarea");
        textarea.className = "user-edit-textarea";
        textarea.maxLength = MAX_MESSAGE_LENGTH;
        textarea.value = msg.content;

        const controls = document.createElement("div");
        controls.className = "user-edit-controls";

        const cancelBtn = document.createElement("button");
        cancelBtn.type = "button";
        cancelBtn.className = "edit-cancel-btn";
        cancelBtn.textContent = "Cancel";
        cancelBtn.addEventListener("click", cancelEditUserMessage);

        const saveBtn = document.createElement("button");
        saveBtn.type = "button";
        saveBtn.className = "edit-save-btn";
        saveBtn.textContent = "Save & Send";
        saveBtn.addEventListener("click", () =>
          saveEditedUserMessage(index, textarea.value)
        );

        textarea.addEventListener("keydown", (e) => {
          if (e.key === "Enter" && !e.shiftKey) {
            e.preventDefault();
            saveEditedUserMessage(index, textarea.value);
          } else if (e.key === "Escape") {
            cancelEditUserMessage();
          }
        });

        controls.appendChild(cancelBtn);
        controls.appendChild(saveBtn);
        editBox.appendChild(textarea);
        editBox.appendChild(controls);
        row.appendChild(editBox);

        setTimeout(() => textarea.focus(), 0);
        return row;
      }

      const wrapper = document.createElement("div");
      wrapper.className = "user-message-wrapper";

      const bubble = document.createElement("div");
      bubble.className = "message-bubble";
      bubble.textContent = msg.content;

      const actions = document.createElement("div");
      actions.className = "user-message-actions";

      const copyBtn = document.createElement("button");
      copyBtn.type = "button";
      copyBtn.className = "msg-action-btn";
      copyBtn.title = "Copy message";
      copyBtn.setAttribute("aria-label", "Copy message");
      copyBtn.innerHTML = ICON_COPY;
      copyBtn.addEventListener("click", () => copyText(msg.content, copyBtn, true));

      const editBtn = document.createElement("button");
      editBtn.type = "button";
      editBtn.className = "msg-action-btn";
      editBtn.title = "Edit message";
      editBtn.setAttribute("aria-label", "Edit message");
      editBtn.innerHTML = ICON_EDIT;
      editBtn.disabled = isLoading;
      editBtn.addEventListener("click", () => startEditUserMessage(index));

      actions.appendChild(copyBtn);
      actions.appendChild(editBtn);

      wrapper.appendChild(bubble);
      wrapper.appendChild(actions);
      row.appendChild(wrapper);
      return row;
    }

    const bubble = document.createElement("div");
    bubble.className = "message-bubble";

    const header = document.createElement("div");
    header.className = "message-header";

    const sender = document.createElement("span");
    sender.className = "sender-name";
    sender.textContent = "AskAnything";

    const actions = document.createElement("div");
    actions.className = "message-actions";

    const copyBtn = document.createElement("button");
    copyBtn.type = "button";
    copyBtn.className = "msg-action-btn";
    copyBtn.title = "Copy response";
    copyBtn.setAttribute("aria-label", "Copy response");
    copyBtn.innerHTML = ICON_COPY;
    copyBtn.addEventListener("click", () => copyText(msg.content, copyBtn, true));
    actions.appendChild(copyBtn);

    if (isLastAssistant) {
      const regenBtn = document.createElement("button");
      regenBtn.type = "button";
      regenBtn.className = "msg-action-btn";
      regenBtn.title = "Regenerate response";
      regenBtn.setAttribute("aria-label", "Regenerate response");
      regenBtn.innerHTML = ICON_REGEN;
      regenBtn.disabled = isLoading;
      regenBtn.addEventListener("click", regenerateLastResponse);
      actions.appendChild(regenBtn);
    }

    header.appendChild(sender);
    header.appendChild(actions);

    const body = document.createElement("div");
    body.className = "markdown-body";
    body.innerHTML = renderSafeMarkdown(msg.content);

    // Attach copy handlers for fenced code blocks
    body.querySelectorAll(".copy-code-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const codeEl = btn
          .closest(".code-block-wrapper")
          ?.querySelector("code");
        if (codeEl) {
          copyText(codeEl.textContent || "", btn);
        }
      });
    });

    bubble.appendChild(header);
    bubble.appendChild(body);
    row.appendChild(bubble);
    return row;
  }

  function createLoadingElement() {
    const row = document.createElement("div");
    row.className = "message-row assistant";
    row.id = "loadingIndicator";

    const bubble = document.createElement("div");
    bubble.className = "message-bubble loading-bubble";

    const sender = document.createElement("span");
    sender.className = "sender-name";
    sender.textContent = "AskAnything";

    const status = document.createElement("div");
    status.className = "loading-status";
    status.innerHTML =
      '<span>Thinking</span><span class="typing-dots"><span></span><span></span><span></span></span>';

    bubble.appendChild(sender);
    bubble.appendChild(status);
    row.appendChild(bubble);
    return row;
  }

  function createErrorElement(errorMessage) {
    const card = document.createElement("div");
    card.className = "error-card";
    card.setAttribute("role", "alert");

    const text = document.createElement("span");
    text.className = "error-text";
    text.textContent = errorMessage;

    const retryBtn = document.createElement("button");
    retryBtn.type = "button";
    retryBtn.className = "retry-btn";
    retryBtn.textContent = "Retry";
    retryBtn.addEventListener("click", retryLastRequest);

    card.appendChild(text);
    card.appendChild(retryBtn);
    return card;
  }

  function renderMessages() {
    const conv = getActiveConversation();
    chatTitle.textContent = conv ? conv.title : "AskAnything";
    chatMessages.innerHTML = "";

    if (!conv || conv.messages.length === 0) {
      chatMessages.appendChild(createWelcomeScreen());
    } else {
      let lastAssistantIndex = -1;
      for (let i = conv.messages.length - 1; i >= 0; i--) {
        if (conv.messages[i].role === "assistant") {
          lastAssistantIndex = i;
          break;
        }
      }

      conv.messages.forEach((msg, index) => {
        chatMessages.appendChild(
          createMessageElement(msg, index, index === lastAssistantIndex)
        );
      });
    }

    if (isLoading) {
      chatMessages.appendChild(createLoadingElement());
    } else if (lastError) {
      chatMessages.appendChild(createErrorElement(lastError));
    }

    scrollToBottom();
  }

  function renderAll() {
    renderHistory();
    renderMessages();
    updateInputControls();
  }

  function scrollToBottom() {
    chatMessages.scrollTop = chatMessages.scrollHeight;
  }

  function showValidationError(message) {
    validationBanner.textContent = message;
    validationBanner.classList.remove("hidden");
  }

  function clearValidationError() {
    validationBanner.textContent = "";
    validationBanner.classList.add("hidden");
  }

  function updateInputControls() {
    const value = messageInput.value;
    charCounter.textContent = `${value.length} / ${MAX_MESSAGE_LENGTH}`;

    // Auto-resize textarea
    messageInput.style.height = "auto";
    messageInput.style.height = `${Math.min(messageInput.scrollHeight, 160)}px`;

    sendBtn.disabled = isLoading || value.trim().length === 0;
  }

  async function copyText(text, buttonEl, isIconOnly = false) {
    try {
      await navigator.clipboard.writeText(text);
      if (isIconOnly) {
        buttonEl.innerHTML = ICON_CHECK;
        buttonEl.classList.add("copied");
        setTimeout(() => {
          buttonEl.innerHTML = ICON_COPY;
          buttonEl.classList.remove("copied");
        }, 1500);
      } else {
        const original = buttonEl.textContent;
        buttonEl.textContent = "Copied!";
        setTimeout(() => {
          buttonEl.textContent = original;
        }, 1500);
      }
    } catch {
      if (!isIconOnly) buttonEl.textContent = "Failed";
    }
  }

  async function requestAiReply(messagesPayload) {
    if (!navigator.onLine) {
      throw new Error(
        "No internet connection. Please check your network and try again."
      );
    }

    const controller = new AbortController();
    const timeoutId = setTimeout(() => controller.abort(), CLIENT_TIMEOUT_MS);

    try {
      const response = await fetch("/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ messages: messagesPayload }),
        signal: controller.signal,
      });

      let data = null;
      try {
        data = await response.json();
      } catch {
        data = null;
      }

      if (!response.ok) {
        const detail =
          data && typeof data.detail === "string"
            ? data.detail
            : `Request failed with status ${response.status}.`;
        throw new Error(detail);
      }

      if (!data || typeof data.reply !== "string" || !data.reply.trim()) {
        throw new Error(
          "The AI returned an empty response. Please try again."
        );
      }

      return data.reply.trim();
    } catch (err) {
      if (err.name === "AbortError") {
        throw new Error(
          "Request timed out. The AI took too long to respond. Please try again."
        );
      }
      if (err instanceof TypeError) {
        throw new Error(
          "Unable to connect to the server. Please verify the backend is running."
        );
      }
      throw err;
    } finally {
      clearTimeout(timeoutId);
    }
  }

  function stopTypingEffect() {
    if (typingTimer) {
      clearInterval(typingTimer);
      typingTimer = null;
    }
  }

  function attachCodeCopyHandlers(container) {
    container.querySelectorAll(".copy-code-btn").forEach((btn) => {
      btn.addEventListener("click", () => {
        const codeEl = btn
          .closest(".code-block-wrapper")
          ?.querySelector("code");
        if (codeEl) {
          copyText(codeEl.textContent || "", btn);
        }
      });
    });
  }

  function animateAssistantReply(conv, fullReply) {
    stopTypingEffect();
    const tokens = fullReply.match(/\S+\s*/g) || [fullReply];
    const messageBodies = chatMessages.querySelectorAll(
      ".message-row.assistant .markdown-body"
    );
    const targetBody = messageBodies[messageBodies.length - 1];
    if (!targetBody) return;

    const startTime = performance.now();
    let renderedCount = 0;
    targetBody.innerHTML = "";

    const finish = () => {
      stopTypingEffect();
      targetBody.innerHTML = renderSafeMarkdown(fullReply);
      attachCodeCopyHandlers(targetBody);
      scrollToBottom();
    };

    typingTimer = setInterval(() => {
      if (getActiveConversation()?.id !== conv.id) {
        stopTypingEffect();
        return;
      }

      const elapsedSeconds = (performance.now() - startTime) / 1000;
      const targetCount = Math.min(
        tokens.length,
        Math.max(1, Math.floor(elapsedSeconds * TYPING_WORDS_PER_SECOND) + 1)
      );

      if (targetCount > renderedCount) {
        renderedCount = targetCount;
        const partial = tokens.slice(0, renderedCount).join("");
        targetBody.innerHTML = renderSafeMarkdown(partial);
        scrollToBottom();
      }

      if (renderedCount >= tokens.length) {
        finish();
      }
    }, 33);
  }

  async function executeChatRequest(conv) {
    stopTypingEffect();
    isLoading = true;
    lastError = null;
    renderMessages();
    updateInputControls();

    let receivedReply = null;
    try {
      receivedReply = await requestAiReply(conv.messages);
      conv.messages.push({ role: "assistant", content: receivedReply });
      saveState();
    } catch (err) {
      lastError = err.message || "Something went wrong. Please try again.";
    } finally {
      isLoading = false;
      renderAll();
      if (receivedReply) {
        animateAssistantReply(conv, receivedReply);
      }
      messageInput.focus();
    }
  }

  async function sendMessage() {
    if (isLoading) return;

    const rawText = messageInput.value;
    const trimmed = rawText.trim();

    if (!trimmed) {
      showValidationError("Please enter a message before sending.");
      return;
    }

    if (trimmed.length > MAX_MESSAGE_LENGTH) {
      showValidationError(
        `Message cannot exceed ${MAX_MESSAGE_LENGTH} characters.`
      );
      return;
    }

    clearValidationError();

    const conv = getActiveConversation();
    if (!conv) return;

    if (conv.messages.length === 0) {
      conv.title =
        trimmed.length > 36 ? `${trimmed.slice(0, 36)}...` : trimmed;
    }

    conv.messages.push({ role: "user", content: trimmed });
    messageInput.value = "";
    saveState();
    renderHistory();
    updateInputControls();

    await executeChatRequest(conv);
  }

  async function retryLastRequest() {
    if (isLoading) return;
    const conv = getActiveConversation();
    if (!conv || conv.messages.length === 0) return;

    // Ensure the last message is a user message before retrying
    if (conv.messages[conv.messages.length - 1].role !== "user") {
      return;
    }
    await executeChatRequest(conv);
  }

  async function regenerateLastResponse() {
    if (isLoading) return;
    const conv = getActiveConversation();
    if (!conv || conv.messages.length < 2) return;

    if (conv.messages[conv.messages.length - 1].role === "assistant") {
      conv.messages.pop();
      saveState();
      await executeChatRequest(conv);
    }
  }

  // Mobile sidebar helpers
  function openMobileSidebar() {
    sidebar.classList.add("open");
    sidebarBackdrop.classList.add("visible");
  }

  function closeMobileSidebar() {
    sidebar.classList.remove("open");
    sidebarBackdrop.classList.remove("visible");
  }

  // Theme helpers
  function applyTheme(theme) {
    document.documentElement.setAttribute("data-theme", theme);
    if (theme === "dark") {
      themeIcon.textContent = "☀️";
      themeLabel.textContent = "Light Mode";
    } else {
      themeIcon.textContent = "🌙";
      themeLabel.textContent = "Dark Mode";
    }
    localStorage.setItem(THEME_KEY, theme);
  }

  function initTheme() {
    const saved = localStorage.getItem(THEME_KEY);
    applyTheme(saved === "dark" ? "dark" : "light");
  }

  // Event listeners
  chatForm.addEventListener("submit", (e) => {
    e.preventDefault();
    sendMessage();
  });

  messageInput.addEventListener("input", () => {
    clearValidationError();
    updateInputControls();
  });

  messageInput.addEventListener("keydown", (e) => {
    if (e.key === "Enter" && !e.shiftKey) {
      e.preventDefault();
      sendMessage();
    }
  });

  newChatBtn.addEventListener("click", () => createNewConversation(true));
  headerNewChatBtn.addEventListener("click", () => createNewConversation(true));
  clearHistoryBtn.addEventListener("click", clearAllHistory);

  openSidebarBtn.addEventListener("click", openMobileSidebar);
  closeSidebarBtn.addEventListener("click", closeMobileSidebar);
  sidebarBackdrop.addEventListener("click", closeMobileSidebar);

  themeToggleBtn.addEventListener("click", () => {
    const current = document.documentElement.getAttribute("data-theme");
    applyTheme(current === "dark" ? "light" : "dark");
  });

  // Initialize app
  initTheme();
  loadState();
  renderAll();
})();
