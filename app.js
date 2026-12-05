    const starterMemories = [
      { id: "m1", title: "The 2-minute rule", content: "When starting a new habit, make it take less than two minutes. Scale down the habit until it can be done in two minutes or less. The point is to master the art of showing up.", collection: "Learning", tags: ["habits", "book notes"], type: "Book note", icon: "▤", tone: "purple", date: "May 20", starred: true },
      { id: "m2", title: "Ideas for the team offsite", content: "A no-slides day. Morning walk and conversation prompts, then a collaborative roadmap session. Ask everyone to bring one thing they'd like to stop doing.", collection: "Work & ideas", tags: ["team", "planning"], type: "Quick note", icon: "✎", tone: "", date: "May 19", starred: false },
      { id: "m3", title: "A better weekly review", content: "Friday afternoon: clear inbox, celebrate one win, choose next week's focus. Keep it to 20 minutes and finish by writing down what can wait.", collection: "Life notes", tags: ["routine", "reflection"], type: "Quick note", icon: "✎", tone: "", date: "May 18", starred: true },
      { id: "m4", title: "On making ideas stick", content: "Explain the idea in plain language. Connect it to something familiar. A good explanation is a test of whether I understand it, not just whether I remember the words.", collection: "Learning", tags: ["learning", "ideas"], type: "Highlight", icon: "❝", tone: "amber", date: "May 16", starred: false },
      { id: "m5", title: "Tiny garden, big plans", content: "Basil and mint on the sunny windowsill. Try cherry tomatoes outside once the nights are warmer. Remember to use pots with drainage.", collection: "Life notes", tags: ["home", "weekend"], type: "Quick note", icon: "✎", tone: "", date: "May 14", starred: false },
      { id: "m6", title: "Reading: Four Thousand Weeks", content: "We don't get to do everything, and we shouldn't try. Choosing what to neglect is a way of reclaiming agency over our time.", collection: "Reading list", tags: ["books", "time"], type: "Book note", icon: "▤", tone: "purple", date: "May 12", starred: false },
      { id: "m7", title: "Project: thoughtful onboarding", content: "First session should help someone get one useful result quickly. Ask about their workflow before showing features. Make importing and undo feel safe.", collection: "Work & ideas", tags: ["product", "onboarding"], type: "Project", icon: "◇", tone: "amber", date: "May 10", starred: true },
      { id: "m8", title: "Weekend recipe to try", content: "Roast cauliflower with cumin and smoked paprika. Finish with lemon, tahini, parsley and toasted chickpeas. Serve with warm flatbread.", collection: "Life notes", tags: ["food", "weekend"], type: "Quick note", icon: "✎", tone: "", date: "May 8", starred: false }
    ];

    const legacyStorageKeys = {
      memories: "recall-memories-v1",
      trash: "leet-mind-trash-v1",
      settings: "leet-mind-settings-v1"
    };
    const activeAccountStorageKey = "leet-mind-active-account-v1";
    const legacySessionStorageKey = "leet-mind-demo-session-v1";
    const localAccountId = "local";
    let businessSession = null;
    try {
      const savedSession = localStorage.getItem(activeAccountStorageKey) || sessionStorage.getItem(legacySessionStorageKey);
      businessSession = savedSession ? JSON.parse(savedSession) : null;
      if (!businessSession || !businessSession.email) businessSession = null;
      if (businessSession) {
        businessSession.email = businessSession.email.trim().toLowerCase();
        localStorage.setItem(activeAccountStorageKey, JSON.stringify(businessSession));
      }
    } catch (error) {
      businessSession = null;
    }
    let activeAccountId = businessSession ? businessSession.email : localAccountId;

    function workspaceKey(type, accountId) {
      return `leet-mind-workspace-v1:${encodeURIComponent(accountId)}:${type}`;
    }

    function readWorkspaceValue(type, legacyKey, fallback) {
      const currentKey = workspaceKey(type, activeAccountId);
      try {
        const saved = localStorage.getItem(currentKey);
        if (saved !== null) return JSON.parse(saved);
        if (activeAccountId === localAccountId && legacyKey) {
          const legacyValue = localStorage.getItem(legacyKey);
          if (legacyValue !== null) {
            const parsed = JSON.parse(legacyValue);
            localStorage.setItem(currentKey, JSON.stringify(parsed));
            return parsed;
          }
        }
      } catch (error) {
        showToast(`Could not load this workspace's ${type}. Check browser storage.`);
      }
      const value = typeof fallback === "function" ? fallback() : fallback;
      try {
        localStorage.setItem(currentKey, JSON.stringify(value));
      } catch (error) {
        showToast(`Could not initialize this workspace's ${type}. Check browser storage.`);
      }
      return value;
    }

    let storageKey = workspaceKey("memories", activeAccountId);
    let trashStorageKey = workspaceKey("trash", activeAccountId);
    let settingsStorageKey = workspaceKey("settings", activeAccountId);
    let memories = readWorkspaceValue("memories", legacyStorageKeys.memories, () => activeAccountId === localAccountId ? starterMemories : []);
    if (!Array.isArray(memories)) memories = activeAccountId === localAccountId ? [...starterMemories] : [];
    let trashedMemories = readWorkspaceValue("trash", legacyStorageKeys.trash, []);
    if (!Array.isArray(trashedMemories)) trashedMemories = [];
    function loadSettings() {
      const settings = { name: "", company: "", theme: "light", compact: false, assistantMode: "balanced", ...readWorkspaceValue("settings", legacyStorageKeys.settings, {}) };
      if (!["quick", "balanced", "thorough"].includes(settings.assistantMode)) settings.assistantMode = "balanced";
      return settings;
    }
    let appSettings = loadSettings();
    let currentView = "all";
    let sortNewest = true;
    const grid = document.getElementById("memory-grid");
    const searchInput = document.getElementById("search-input");
    const chatMessages = document.getElementById("chat-messages");
    const modal = document.getElementById("modal-backdrop");
    const savedList = document.getElementById("saved-list");
    const libraryItems = new Map();
    let recorder = null;
    let recognition = null;
    let microphoneStream = null;
    let recordingChunks = [];
    let recordingActive = false;
    let recordingStartedAt = 0;
    let elapsedTimer = null;
    let activeTranscript = "";
    let recognitionEndPromise = Promise.resolve();
    let finishRecognition;
    const libraryDatabases = new Map();
    let recordingAccountId = null;
    let recordingSaving = false;

    function openLibraryDatabase(accountId) {
      if (libraryDatabases.has(accountId)) return libraryDatabases.get(accountId);
      const databasePromise = new Promise((resolve, reject) => {
        if (!window.indexedDB) {
          reject(new Error("This browser does not support local file storage."));
          return;
        }
        const databaseName = `leet-mind-library-v1:${encodeURIComponent(accountId)}`;
        const request = indexedDB.open(databaseName, 1);
        request.onupgradeneeded = () => {
          if (!request.result.objectStoreNames.contains("items")) request.result.createObjectStore("items", { keyPath: "id" });
        };
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error || new Error("Could not open local file storage."));
      });
      libraryDatabases.set(accountId, databasePromise);
      databasePromise.catch(() => libraryDatabases.delete(accountId));
      return databasePromise;
    }

    async function saveLibraryItem(item, accountId = activeAccountId) {
      const database = await openLibraryDatabase(accountId);
      return new Promise((resolve, reject) => {
        const transaction = database.transaction("items", "readwrite");
        transaction.objectStore("items").put(item);
        transaction.oncomplete = () => resolve();
        transaction.onerror = () => reject(transaction.error || new Error("Could not save this item."));
        transaction.onabort = () => reject(transaction.error || new Error("Saving this item was cancelled."));
      });
    }

    async function loadLibraryItems(accountId = activeAccountId) {
      const database = await openLibraryDatabase(accountId);
      return new Promise((resolve, reject) => {
        const request = database.transaction("items", "readonly").objectStore("items").getAll();
        request.onsuccess = () => resolve(request.result);
        request.onerror = () => reject(request.error || new Error("Could not load saved items."));
      });
    }

    async function deleteLibraryItem(id, accountId = activeAccountId) {
      const database = await openLibraryDatabase(accountId);
      const item = libraryItems.get(id);
      if (!item) throw new Error("The saved item was not found.");
      const deletedItem = { ...item, deletedAt: Date.now() };
      return new Promise((resolve, reject) => {
        const transaction = database.transaction("items", "readwrite");
        transaction.objectStore("items").put(deletedItem);
        transaction.oncomplete = () => {
          if (accountId === activeAccountId) libraryItems.set(id, deletedItem);
          resolve();
        };
        transaction.onerror = () => reject(transaction.error || new Error("Could not remove this item."));
      });
    }

    async function permanentlyDeleteLibraryItem(id, accountId = activeAccountId) {
      const database = await openLibraryDatabase(accountId);
      return new Promise((resolve, reject) => {
        const transaction = database.transaction("items", "readwrite");
        transaction.objectStore("items").delete(id);
        transaction.oncomplete = () => {
          if (accountId === activeAccountId) libraryItems.delete(id);
          resolve();
        };
        transaction.onerror = () => reject(transaction.error || new Error("Could not permanently delete this item."));
      });
    }

    function formatBytes(bytes) {
      if (bytes < 1024) return `${bytes} B`;
      if (bytes < 1024 * 1024) return `${(bytes / 1024).toFixed(0)} KB`;
      return `${(bytes / (1024 * 1024)).toFixed(1)} MB`;
    }

    function renderLibrary() {
      const items = [...libraryItems.values()].filter(item => !item.deletedAt).sort((a, b) => b.createdAt - a.createdAt);
      document.getElementById("saved-count").textContent = `${items.length} ${items.length === 1 ? "item" : "items"}`;
      updateRecoveryCount();
      if (!items.length) {
        savedList.innerHTML = '<span class="saved-empty">Nothing saved yet.</span>';
        return;
      }
      savedList.innerHTML = items.map(item => {
        const isMeeting = item.kind === "meeting";
        const detail = isMeeting ? "Transcript" : `Important file · ${formatBytes(item.size || 0)}`;
        const downloads = isMeeting
          ? `<button data-library-action="transcript" data-library-id="${escapeHTML(item.id)}">Transcript</button>${item.audio && item.audio.size ? `<button data-library-action="audio" data-library-id="${escapeHTML(item.id)}">Audio</button>` : ""}`
          : `<button data-library-action="file" data-library-id="${escapeHTML(item.id)}">Open</button>`;
        return `<div class="saved-item"><span class="saved-item-icon" aria-hidden="true">${isMeeting ? "◉" : "▤"}</span><span class="saved-item-name" title="${escapeHTML(item.title)}">${escapeHTML(item.title)}</span><span class="saved-item-meta">${escapeHTML(detail)}</span>${downloads}<button aria-label="Move ${escapeHTML(item.title)} to Recovery" data-library-action="delete" data-library-id="${escapeHTML(item.id)}">×</button></div>`;
      }).join("");
    }

    function updateRecoveryCount() {
      const fileCount = [...libraryItems.values()].filter(item => item.deletedAt).length;
      const total = trashedMemories.length + fileCount;
      document.getElementById("recovery-count").textContent = total ? `(${total})` : "";
    }

    function saveTrashedMemories() {
      try {
        localStorage.setItem(trashStorageKey, JSON.stringify(trashedMemories));
      } catch (error) {
        showToast("Couldn't update Recovery. Check browser storage and try again.");
      }
    }

    function renderRecovery() {
      const recoveryList = document.getElementById("recovery-list");
      const files = [...libraryItems.values()].filter(item => item.deletedAt);
      const entries = [
        ...trashedMemories.map(memory => ({ ...memory, recoveryKind: "memory" })),
        ...files.map(item => ({ ...item, recoveryKind: "file" }))
      ].sort((a, b) => (b.deletedAt || 0) - (a.deletedAt || 0));
      updateRecoveryCount();
      if (!entries.length) {
        recoveryList.innerHTML = '<div class="recovery-empty">Recovery is empty. Deleted memories and files will appear here.</div>';
        return;
      }
      recoveryList.innerHTML = entries.map(item => {
        const isMemory = item.recoveryKind === "memory";
        const label = isMemory ? "Memory" : item.kind === "meeting" ? "Meeting" : "File";
        return `<div class="recovery-item"><div class="recovery-item-copy"><strong>${escapeHTML(item.title)}</strong><span>${label} · deleted ${new Date(item.deletedAt).toLocaleString()}</span></div><button class="secondary-button" data-recovery-action="restore" data-recovery-kind="${item.recoveryKind}" data-recovery-id="${escapeHTML(item.id)}">Restore</button><button class="secondary-button" data-recovery-action="delete" data-recovery-kind="${item.recoveryKind}" data-recovery-id="${escapeHTML(item.id)}">Delete forever</button></div>`;
      }).join("");
    }

    async function refreshLibrary(accountId = activeAccountId) {
      try {
        const items = await loadLibraryItems(accountId);
        if (accountId !== activeAccountId) return;
        libraryItems.clear();
        items.forEach(item => libraryItems.set(item.id, item));
        renderLibrary();
      } catch (error) {
        if (accountId !== activeAccountId) return;
        savedList.innerHTML = '<span class="saved-empty">Local storage is unavailable. Your recordings could not be loaded.</span>';
        showToast(error.message || "Could not load saved meetings and files.");
      }
    }

    function downloadBlob(blob, filename) {
      if (!blob) {
        showToast("There is no saved audio for this meeting.");
        return;
      }
      const url = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = url;
      link.download = filename;
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
    }

    function updateRecordingTime() {
      const seconds = Math.floor((Date.now() - recordingStartedAt) / 1000);
      const minutesText = String(Math.floor(seconds / 60)).padStart(2, "0");
      const secondsText = String(seconds % 60).padStart(2, "0");
      document.getElementById("recording-time").textContent = `${minutesText}:${secondsText}`;
    }

    async function startMeetingRecording() {
      const startButton = document.getElementById("start-recording");
      const stopButton = document.getElementById("stop-recording");
      const status = document.getElementById("record-status");
      const statusDot = document.getElementById("record-status-dot");
      const transcriptPreview = document.getElementById("live-transcript");
      recordingAccountId = activeAccountId;
      startButton.disabled = true;
      status.textContent = "Waiting for microphone permission...";
      try {
        if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
          throw new Error("Microphone recording is not available here. Open this page in a supported browser over HTTPS or localhost.");
        }
        if (!window.MediaRecorder) throw new Error("This browser cannot record audio.");
        microphoneStream = await navigator.mediaDevices.getUserMedia({ audio: true });
        recordingChunks = [];
        activeTranscript = "";
        transcriptPreview.textContent = "Listening...";
        transcriptPreview.classList.remove("placeholder");
        const audioOptions = MediaRecorder.isTypeSupported("audio/webm;codecs=opus") ? { mimeType: "audio/webm;codecs=opus" } : {};
        recorder = new MediaRecorder(microphoneStream, audioOptions);
        recorder.ondataavailable = event => {
          if (event.data && event.data.size) recordingChunks.push(event.data);
        };
        recorder.onerror = event => {
          status.textContent = event.error && event.error.message ? event.error.message : "The recording encountered an error.";
        };
        recorder.onstop = async () => {
          if (recognition) {
            await Promise.race([recognitionEndPromise, new Promise(resolve => setTimeout(resolve, 1200))]);
          }
          microphoneStream.getTracks().forEach(track => track.stop());
          microphoneStream = null;
          const audioType = recorder.mimeType || "audio/webm";
          const audio = new Blob(recordingChunks, { type: audioType });
          const titleInput = document.getElementById("meeting-title");
          const title = titleInput.value.trim() || `Meeting · ${new Date(recordingStartedAt).toLocaleString()}`;
          const item = {
            id: `meeting-${recordingStartedAt}`,
            kind: "meeting",
            title,
            createdAt: recordingStartedAt,
            transcript: activeTranscript.trim(),
            audio,
            mimeType: audioType,
            durationMs: Date.now() - recordingStartedAt
          };
          try {
            await saveLibraryItem(item, recordingAccountId || activeAccountId);
            libraryItems.set(item.id, item);
            renderLibrary();
            status.textContent = item.transcript ? "Recording and transcript saved in this browser." : "Audio saved. No transcript was captured; check speech recognition support and permission.";
            showToast(item.transcript ? "Meeting audio and transcript saved." : "Meeting audio saved; transcript is empty.");
          } catch (error) {
            status.textContent = "Recording stopped, but it could not be saved.";
            showToast(error.message || "Could not save this meeting.");
          }
          startButton.disabled = false;
          document.getElementById("recording-time").textContent = "";
          titleInput.value = "";
          recordingAccountId = null;
          recordingSaving = false;
        };

        const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
        recognition = null;
        if (SpeechRecognition) {
          recognition = new SpeechRecognition();
          recognitionEndPromise = new Promise(resolve => { finishRecognition = resolve; });
          recognition.continuous = true;
          recognition.interimResults = true;
          recognition.lang = navigator.language || "en-US";
          recognition.onend = () => {
            if (finishRecognition) {
              finishRecognition();
              finishRecognition = null;
            }
          };
          recognition.onresult = event => {
            const parts = [];
            for (let index = 0; index < event.results.length; index += 1) parts.push(event.results[index][0].transcript);
            activeTranscript = parts.join(" ").trim();
            transcriptPreview.textContent = activeTranscript || "Listening...";
          };
          recognition.onerror = event => {
            if (event.error === "not-allowed" || event.error === "service-not-allowed") {
              status.textContent = "Audio is recording, but speech recognition permission was denied.";
            } else if (event.error !== "no-speech" && event.error !== "aborted") {
              status.textContent = `Audio is recording; transcription issue: ${event.error}.`;
            }
          };
        } else {
          transcriptPreview.textContent = "Live transcription is unavailable in this browser. The audio recording will still be saved.";
        }

        recordingStartedAt = Date.now();
        recordingActive = true;
        recorder.start(1000);
        startButton.hidden = true;
        stopButton.hidden = false;
        statusDot.classList.add("live");
        status.textContent = recognition ? "Recording and transcribing. Speak naturally." : "Recording audio. Live transcription is not supported in this browser.";
        elapsedTimer = setInterval(updateRecordingTime, 1000);
        updateRecordingTime();
        if (recognition) {
          try {
            recognition.start();
          } catch (error) {
            status.textContent = "Recording audio. Speech recognition could not start in this browser.";
            recognition = null;
          }
        }
      } catch (error) {
        if (microphoneStream) microphoneStream.getTracks().forEach(track => track.stop());
        microphoneStream = null;
        recordingAccountId = null;
        startButton.disabled = false;
        status.textContent = error.message || "Could not start recording.";
        showToast(status.textContent);
      }
    }

    function stopMeetingRecording() {
      if (!recorder || recorder.state === "inactive") return;
      recordingActive = false;
      recordingSaving = true;
      clearInterval(elapsedTimer);
      elapsedTimer = null;
      document.getElementById("stop-recording").hidden = true;
      document.getElementById("record-status-dot").classList.remove("live");
      document.getElementById("record-status").textContent = "Finishing and saving your meeting...";
      if (recognition) {
        try {
          recognition.stop();
        } catch (error) {
          document.getElementById("record-status").textContent = "Saving audio; speech recognition stopped unexpectedly.";
        }
      }
      recorder.stop();
    }

    function saveMemories() {
      try {
        localStorage.setItem(storageKey, JSON.stringify(memories));
      } catch (error) {
        showToast("Couldn't save in this browser. Check storage settings and try again.");
      }
    }

    function renderMemories() {
      const term = searchInput.value.trim().toLowerCase();
      let shown = memories.filter(memory => !memory.deletedAt && (() => {
        const matchesText = [memory.title, memory.content, memory.collection, ...(memory.tags || [])].join(" ").toLowerCase().includes(term);
        const matchesView = currentView === "all" || (currentView === "starred" && memory.starred) || (currentView === "recent" && memories.indexOf(memory) < 5);
        return matchesText && matchesView;
      })());
      if (sortNewest) shown = [...shown].reverse();
      document.getElementById("all-count").textContent = memories.length;
      document.getElementById("visible-count").textContent = `(${shown.length})`;
      const heading = currentView === "starred" ? "Starred memories" : currentView === "recent" ? "Recently added" : term ? "Search results" : "Your memories";
      document.getElementById("memory-heading").childNodes[0].textContent = heading + " ";
      if (!shown.length) {
        grid.innerHTML = `<div class="empty-state">${term ? "No memories match that search. Try another word or add a new memory." : "Nothing here yet. Save a memory to get started."}</div>`;
        return;
      }
      grid.innerHTML = shown.map(memory => `
        <article class="memory-card">
          <div class="card-top"><span class="type-icon ${escapeHTML(memory.tone || "")}">${escapeHTML(memory.icon || "✎")}</span><span class="type-label">${escapeHTML(memory.type || "Quick note")}</span><button class="star-button ${memory.starred ? "starred" : ""}" data-star="${escapeHTML(memory.id)}" aria-label="${memory.starred ? "Unstar" : "Star"} ${escapeHTML(memory.title)}">${memory.starred ? "★" : "☆"}</button><button class="memory-delete" data-memory-delete="${escapeHTML(memory.id)}" aria-label="Move ${escapeHTML(memory.title)} to Recovery">×</button></div>
          <h3>${escapeHTML(memory.title)}</h3><p>${escapeHTML(memory.content)}</p>
          <div class="card-footer">${(memory.tags || []).slice(0, 2).map(tag => `<span class="tag">${escapeHTML(tag)}</span>`).join("")}<span class="card-date">${escapeHTML(memory.date || "Just now")}</span></div>
        </article>`).join("");
    }

    function escapeHTML(value) {
      return String(value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char]));
    }

    function showToast(message) {
      const toast = document.getElementById("toast");
      toast.textContent = message;
      toast.classList.add("show");
      clearTimeout(showToast.timer);
      showToast.timer = setTimeout(() => toast.classList.remove("show"), 2800);
    }

    function openDialog(id) {
      document.getElementById(id).classList.add("open");
    }

    function closeDialog(id) {
      document.getElementById(id).classList.remove("open");
    }

    function applySettings() {
      document.body.dataset.theme = appSettings.theme === "dim" ? "dim" : "light";
      document.body.classList.toggle("compact-cards", Boolean(appSettings.compact));
      const activeProfile = businessSession || appSettings;
      const name = activeProfile.name || "Local workspace";
      document.getElementById("profile-name").textContent = name;
      document.getElementById("profile-plan").textContent = businessSession ? businessSession.email : "Local workspace";
      document.getElementById("profile-avatar").textContent = name.split(/\s+/).map(part => part[0]).join("").slice(0, 2).toUpperCase() || "LM";
      document.getElementById("business-badge").textContent = businessSession ? businessSession.company : "";
      document.body.classList.toggle("signed-in", Boolean(businessSession));
      document.getElementById("login-link").textContent = businessSession ? "Sign out" : "Sign in";
    }

    function activateWorkspace(session) {
      if (recordingActive || recordingSaving) {
        showToast("Stop and save the current recording before switching users.");
        return false;
      }
      businessSession = session ? {
        ...session,
        email: session.email.trim().toLowerCase()
      } : null;
      activeAccountId = businessSession ? businessSession.email : localAccountId;
      storageKey = workspaceKey("memories", activeAccountId);
      trashStorageKey = workspaceKey("trash", activeAccountId);
      settingsStorageKey = workspaceKey("settings", activeAccountId);
      memories = readWorkspaceValue("memories", legacyStorageKeys.memories, () => activeAccountId === localAccountId ? starterMemories : []);
      if (!Array.isArray(memories)) memories = activeAccountId === localAccountId ? [...starterMemories] : [];
      trashedMemories = readWorkspaceValue("trash", legacyStorageKeys.trash, []);
      if (!Array.isArray(trashedMemories)) trashedMemories = [];
      appSettings = loadSettings();
      libraryItems.clear();
      currentView = "all";
      searchInput.value = "";
      document.getElementById("assistant-mode").value = appSettings.assistantMode;
      updateAssistantModeDescription();
      document.querySelectorAll(".nav-button").forEach(button => button.classList.toggle("active", button.dataset.view === "all"));
      document.getElementById("chat-messages").innerHTML = '<div class="chat-message assistant"><div class="ai-avatar" aria-hidden="true">LM</div><div class="chat-message-content"><div class="chat-byline">Leet Mind</div><div class="chat-bubble"><p>Hi! I can help you find things in your saved memories and meeting transcripts. What are you looking for?</p></div></div></div>';
      document.getElementById("chat-suggestions").hidden = false;
      renderMemories();
      renderLibrary();
      renderRecovery();
      applySettings();
      refreshLibrary(activeAccountId);
      return true;
    }

    function openSettings() {
      document.getElementById("settings-name").value = appSettings.name || "";
      document.getElementById("settings-company").value = appSettings.company || "";
      document.getElementById("settings-theme").value = appSettings.theme === "dim" ? "dim" : "light";
      document.getElementById("settings-compact").checked = Boolean(appSettings.compact);
      openDialog("settings-backdrop");
    }

    function exportLocalData() {
      const exportData = {
        account: businessSession ? businessSession.email : "local workspace",
        exportedAt: new Date().toISOString(),
        memories: memories.filter(memory => !memory.deletedAt),
        deletedMemories: trashedMemories,
        meetings: [...libraryItems.values()].filter(item => item.kind === "meeting").map(item => ({
          title: item.title,
          createdAt: item.createdAt,
          transcript: item.transcript || "",
          deletedAt: item.deletedAt || null
        })),
        files: [...libraryItems.values()].filter(item => item.kind === "file").map(item => ({
          title: item.title,
          createdAt: item.createdAt,
          size: item.size,
          deletedAt: item.deletedAt || null
        }))
      };
      downloadBlob(new Blob([JSON.stringify(exportData, null, 2)], { type: "application/json" }), "leet-mind-export.json");
      showToast("Notes and transcripts exported. Original audio and file contents are not included.");
    }

    async function handleRecoveryAction(action, kind, id) {
      if (action === "restore") {
        if (kind === "memory") {
          const index = trashedMemories.findIndex(memory => memory.id === id);
          if (index < 0) return;
          const [memory] = trashedMemories.splice(index, 1);
          delete memory.deletedAt;
          memories.unshift(memory);
          saveTrashedMemories();
          saveMemories();
          renderMemories();
        } else {
          const item = libraryItems.get(id);
          if (!item) return;
          const restored = { ...item };
          delete restored.deletedAt;
          try {
            await saveLibraryItem(restored);
            libraryItems.set(id, restored);
            renderLibrary();
          } catch (error) {
            showToast(error.message || "Could not restore this item.");
            return;
          }
        }
        renderRecovery();
        showToast("Item restored.");
        return;
      }

      if (!window.confirm("Permanently delete this item? This cannot be undone.")) return;
      if (kind === "memory") {
        trashedMemories = trashedMemories.filter(memory => memory.id !== id);
        saveTrashedMemories();
      } else {
        try {
          await permanentlyDeleteLibraryItem(id);
          renderLibrary();
        } catch (error) {
          showToast(error.message || "Could not permanently delete this item.");
          return;
        }
      }
      renderRecovery();
      showToast("Item permanently deleted.");
    }

    function findLeetMindSources(question) {
      const ignoredWords = ["what", "were", "was", "the", "did", "about", "find", "summarize", "current", "have", "with", "from", "that", "this", "your", "are", "and", "for", "into", "my", "me"];
      const words = question.toLowerCase().replace(/[^a-z0-9\s]/g, " ").split(/\s+/).filter(word => word.length > 2 && !ignoredWords.includes(word));
      const mode = appSettings.assistantMode;
      const resultLimit = mode === "quick" ? 2 : mode === "thorough" ? 5 : 3;
      const sources = [
        ...memories.filter(memory => !memory.deletedAt).map(memory => ({
          title: memory.title,
          content: memory.content,
          type: "Memory",
          searchableText: `${memory.title} ${memory.content} ${memory.collection || ""} ${(memory.tags || []).join(" ")}`
        })),
        ...[...libraryItems.values()]
          .filter(item => !item.deletedAt && item.kind === "meeting" && item.transcript)
          .map(item => ({ title: item.title, content: item.transcript, type: "Meeting transcript", searchableText: `${item.title} ${item.transcript}` }))
      ];
      return sources.map(source => {
        const searchableText = source.searchableText.toLowerCase();
        const score = words.reduce((total, word) => total + (searchableText.includes(word) ? (source.title.toLowerCase().includes(word) ? 3 : 1) : 0), 0)
          + (mode === "thorough" && question.trim().length > 3 && searchableText.includes(question.trim().toLowerCase()) ? 2 : 0);
        return { ...source, score };
      }).filter(source => source.score > 0).sort((a, b) => b.score - a.score).slice(0, resultLimit);
    }

    function updateAssistantModeDescription() {
      const descriptions = {
        quick: "Top 2 matches · shorter excerpts",
        balanced: "Top 3 matches · standard excerpts",
        thorough: "Top 5 matches · longer excerpts and phrase matching"
      };
      document.getElementById("assistant-mode-description").textContent = descriptions[appSettings.assistantMode];
    }

    function addChatMessage(role, text, sources) {
      if (role === "user") {
        chatMessages.insertAdjacentHTML("beforeend", `<div class="chat-message user"><div class="chat-message-content"><div class="chat-byline">You</div><div class="chat-bubble"><p>${escapeHTML(text)}</p></div></div></div>`);
      } else {
        const sourceMarkup = sources && sources.length
          ? `<div class="chat-sources">${sources.map(source => `<span class="chat-source">${escapeHTML(source.type)} · ${escapeHTML(source.title)}</span>`).join("")}</div>`
          : "";
        chatMessages.insertAdjacentHTML("beforeend", `<div class="chat-message assistant"><div class="ai-avatar" aria-hidden="true">LM</div><div class="chat-message-content"><div class="chat-byline">Leet Mind</div><div class="chat-bubble"><p>${escapeHTML(text)}</p>${sourceMarkup}</div></div></div>`);
      }
      chatMessages.scrollTop = chatMessages.scrollHeight;
    }

    function sendToLeetMind(question) {
      const cleanQuestion = question.trim();
      if (!cleanQuestion) return;
      addChatMessage("user", cleanQuestion);
      document.getElementById("chat-suggestions").hidden = true;
      const sources = findLeetMindSources(cleanQuestion);
      if (!sources.length) {
        addChatMessage("assistant", "I couldn't find a close match in your saved memories or meeting transcripts. Try another keyword, or save a note or transcript first.", []);
        return;
      }
      const excerpts = sources.map(source => {
        const excerptLimit = appSettings.assistantMode === "quick" ? 160 : appSettings.assistantMode === "thorough" ? 420 : 260;
        const excerpt = source.content.length > excerptLimit ? `${source.content.slice(0, excerptLimit - 3)}...` : source.content;
        return `${source.title}: “${excerpt}”`;
      });
      addChatMessage("assistant", `I found ${sources.length} relevant ${sources.length === 1 ? "item" : "items"} in your saved notes. ${excerpts.join(" ")}`, sources);
    }

    document.getElementById("add-memory").addEventListener("click", () => {
      modal.classList.add("open");
      document.getElementById("memory-title").focus();
    });
    function closeModal() {
      modal.classList.remove("open");
      document.getElementById("memory-form").reset();
    }
    document.getElementById("close-modal").addEventListener("click", closeModal);
    document.getElementById("cancel-modal").addEventListener("click", closeModal);
    modal.addEventListener("click", event => { if (event.target === modal) closeModal(); });
    document.querySelectorAll("[data-close]").forEach(button => button.addEventListener("click", () => closeDialog(button.dataset.close)));
    document.querySelectorAll(".modal-backdrop").forEach(backdrop => backdrop.addEventListener("click", event => {
      if (event.target === backdrop) closeDialog(backdrop.id);
    }));
    document.addEventListener("keydown", event => {
      if (event.key === "Escape") {
        closeModal();
        document.querySelectorAll(".modal-backdrop.open").forEach(backdrop => closeDialog(backdrop.id));
      }
      if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === "k") { event.preventDefault(); searchInput.focus(); }
    });
    document.getElementById("memory-form").addEventListener("submit", event => {
      event.preventDefault();
      const title = document.getElementById("memory-title").value.trim();
      const content = document.getElementById("memory-content").value.trim();
      if (!title || !content) return;
      const collection = document.getElementById("memory-collection").value;
      memories.unshift({ id: `m${Date.now()}`, title, content, collection, tags: [collection.toLowerCase()], type: "Quick note", icon: "✎", tone: "", date: "Just now", starred: false });
      saveMemories();
      currentView = "all";
      document.querySelectorAll(".nav-button").forEach(button => button.classList.toggle("active", button.dataset.view === "all"));
      searchInput.value = "";
      renderMemories();
      closeModal();
      showToast("Memory saved to this browser.");
    });
    grid.addEventListener("click", event => {
      const deleteButton = event.target.closest("[data-memory-delete]");
      if (deleteButton) {
        const index = memories.findIndex(memory => memory.id === deleteButton.dataset.memoryDelete);
        if (index < 0) return;
        const [memory] = memories.splice(index, 1);
        memory.deletedAt = Date.now();
        trashedMemories.unshift(memory);
        saveMemories();
        saveTrashedMemories();
        renderMemories();
        renderRecovery();
        showToast("Memory moved to Recovery.");
        return;
      }
      const button = event.target.closest("[data-star]");
      if (!button) return;
      const memory = memories.find(item => item.id === button.dataset.star);
      if (!memory) return;
      memory.starred = !memory.starred;
      saveMemories();
      renderMemories();
    });
    document.querySelectorAll(".nav-button").forEach(button => button.addEventListener("click", () => {
      currentView = button.dataset.view;
      document.querySelectorAll(".nav-button").forEach(item => item.classList.toggle("active", item === button));
      renderMemories();
    }));
    searchInput.addEventListener("input", renderMemories);
    document.getElementById("chat-form").addEventListener("submit", event => {
      event.preventDefault();
      const input = document.getElementById("chat-input");
      sendToLeetMind(input.value);
      input.value = "";
    });
    document.getElementById("chat-input").addEventListener("keydown", event => {
      if (event.key === "Enter" && !event.shiftKey) {
        event.preventDefault();
        document.getElementById("chat-form").requestSubmit();
      }
    });
    document.querySelectorAll(".chat-suggestions .suggestion").forEach(button => button.addEventListener("click", () => {
      sendToLeetMind(button.dataset.question);
    }));
    document.getElementById("assistant-mode").addEventListener("change", event => {
      const select = event.currentTarget;
      const previousMode = appSettings.assistantMode;
      appSettings.assistantMode = select.value;
      try {
        localStorage.setItem(settingsStorageKey, JSON.stringify(appSettings));
      } catch (error) {
        appSettings.assistantMode = previousMode;
        select.value = previousMode;
        showToast("Could not save assistant mode. Check browser storage and try again.");
        return;
      }
      updateAssistantModeDescription();
    });
    document.getElementById("settings-form").addEventListener("submit", event => {
      event.preventDefault();
      appSettings = {
        name: document.getElementById("settings-name").value.trim(),
        company: document.getElementById("settings-company").value.trim(),
        theme: document.getElementById("settings-theme").value,
        compact: document.getElementById("settings-compact").checked,
        assistantMode: appSettings.assistantMode
      };
      try {
        localStorage.setItem(settingsStorageKey, JSON.stringify(appSettings));
      } catch (error) {
        showToast("Could not save settings. Check browser storage and try again.");
        return;
      }
      applySettings();
      closeDialog("settings-backdrop");
      showToast("Settings saved on this device.");
    });
    document.getElementById("export-data").addEventListener("click", exportLocalData);
    document.getElementById("login-form").addEventListener("submit", event => {
      event.preventDefault();
      const session = {
        name: document.getElementById("login-name").value.trim(),
        email: document.getElementById("login-email").value.trim(),
        company: document.getElementById("login-company").value.trim()
      };
      if (!session.name || !session.email || !session.company) return;
      try {
        if (recordingActive || recordingSaving) {
          showToast("Stop and save the current recording before switching users.");
          return;
        }
        session.email = session.email.toLowerCase();
        localStorage.setItem(activeAccountStorageKey, JSON.stringify(session));
        sessionStorage.removeItem(legacySessionStorageKey);
      } catch (error) {
        showToast("Could not save this preview profile. Check browser storage.");
        return;
      }
      activateWorkspace(session);
      document.getElementById("login-form").reset();
      closeDialog("login-backdrop");
      showToast(`Switched to ${session.email}. Workspace data is separated in this browser.`);
    });
    document.getElementById("login-link").addEventListener("click", () => {
      if (!businessSession) {
        document.getElementById("login-name").value = appSettings.name || "";
        document.getElementById("login-company").value = appSettings.company || "";
        openDialog("login-backdrop");
        return;
      }
      if (recordingActive || recordingSaving) {
        showToast("Stop and save the current recording before switching users.");
        return;
      }
      try {
        localStorage.removeItem(activeAccountStorageKey);
        sessionStorage.removeItem(legacySessionStorageKey);
      } catch (error) {
        showToast("Could not sign out this local preview.");
        return;
      }
      activateWorkspace(null);
      showToast("Switched to the local workspace. Business data remains saved under its work email.");
    });
    document.getElementById("settings-link").addEventListener("click", openSettings);
    document.getElementById("help-link").addEventListener("click", () => openDialog("help-backdrop"));
    document.getElementById("recovery-link").addEventListener("click", () => {
      renderRecovery();
      openDialog("recovery-backdrop");
    });
    document.getElementById("recovery-list").addEventListener("click", event => {
      const button = event.target.closest("[data-recovery-action]");
      if (button) handleRecoveryAction(button.dataset.recoveryAction, button.dataset.recoveryKind, button.dataset.recoveryId);
    });
    document.getElementById("sort-button").addEventListener("click", event => {
      sortNewest = !sortNewest;
      event.currentTarget.innerHTML = `${sortNewest ? "Recently added" : "Oldest first"}&nbsp;⌄`;
      renderMemories();
    });
    document.getElementById("organize-button").addEventListener("click", () => showToast("Your notes are already grouped into collections. AI organization can be connected to review and apply suggestions."));
    document.getElementById("privacy-link").addEventListener("click", () => showToast("Your data stays in browser storage on this device. This prototype does not provide a secure business account or cloud backup."));
    document.getElementById("start-recording").addEventListener("click", startMeetingRecording);
    document.getElementById("stop-recording").addEventListener("click", stopMeetingRecording);
    document.getElementById("meeting-files").addEventListener("change", async event => {
      const files = Array.from(event.target.files || []);
      if (!files.length) return;
      const uploadAccountId = activeAccountId;
      let savedCount = 0;
      let firstError = "";
      for (const file of files) {
        try {
          const item = {
            id: `file-${Date.now()}-${savedCount}`,
            kind: "file",
            title: file.name,
            createdAt: Date.now(),
            blob: file.slice(0, file.size, file.type),
            mimeType: file.type || "application/octet-stream",
            size: file.size,
            important: true
          };
          await saveLibraryItem(item, uploadAccountId);
          if (uploadAccountId === activeAccountId) libraryItems.set(item.id, item);
          savedCount += 1;
        } catch (error) {
          if (!firstError) firstError = error.message || "Could not save a selected file.";
        }
      }
      event.target.value = "";
      if (uploadAccountId === activeAccountId) renderLibrary();
      if (savedCount) showToast(`${savedCount} ${savedCount === 1 ? "file" : "files"} saved to this browser profile.`);
      if (firstError) showToast(firstError);
    });
    savedList.addEventListener("click", async event => {
      const button = event.target.closest("[data-library-action]");
      if (!button) return;
      const item = libraryItems.get(button.dataset.libraryId);
      if (!item) return;
      const action = button.dataset.libraryAction;
      if (action === "transcript") {
        const content = item.transcript || "No transcript was captured for this recording.";
        downloadBlob(new Blob([`${item.title}\n${new Date(item.createdAt).toLocaleString()}\n\n${content}`], { type: "text/plain;charset=utf-8" }), `${item.title.replace(/[\\/:*?"<>|]/g, "-")}.txt`);
      } else if (action === "audio") {
        downloadBlob(item.audio, `${item.title.replace(/[\\/:*?"<>|]/g, "-")}.webm`);
      } else if (action === "file") {
        downloadBlob(item.blob, item.title);
      } else if (action === "delete") {
        try {
          await deleteLibraryItem(item.id);
          renderLibrary();
          renderRecovery();
          showToast("Saved item deleted.");
        } catch (error) {
          showToast(error.message || "Could not delete this item.");
        }
      }
    });
    renderMemories();
    document.getElementById("assistant-mode").value = appSettings.assistantMode;
    updateAssistantModeDescription();
    applySettings();
    refreshLibrary();
