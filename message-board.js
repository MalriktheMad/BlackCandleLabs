const PRODUCTION_API_BASE = "https://api.blackcandlelabs.com";
const LOCAL_API_HOSTS = new Set(["localhost", "127.0.0.1"]);
const API_BASE = LOCAL_API_HOSTS.has(window.location.hostname)
    ? window.location.origin
    : PRODUCTION_API_BASE;

function apiUrl(path) {
    return new URL(path, API_BASE).toString();
}

function apiFetch(path, options = {}) {
    return fetch(apiUrl(path), {
        ...options,
        credentials: "include",
    });
}

async function readJson(response) {
    return response.json().catch(() => ({}));
}

const loginForm = document.querySelector("#login-form");
const loginButton = document.querySelector("#login-submit");
const logoutButton = document.querySelector("#logout-button");
const accountPanel = document.querySelector("#account-panel");
const accountName = document.querySelector("#account-name");
const authStatus = document.querySelector("#auth-status");
const onlineDeveloperList = document.querySelector("#online-developer-list");
const onlineDeveloperCount = document.querySelector("#online-developer-count");
const messageForm = document.querySelector("#message-form");
const messageLoginRequired = document.querySelector("#message-login-required");
const messagesElement = document.querySelector("#messages");
const messageStatus = document.querySelector("#message-status");
const messageSubmit = document.querySelector("#message-submit");
const messageRefresh = document.querySelector("#message-refresh");
const fileTransfer = document.querySelector("#file-transfer");
const galleryPrototype = document.querySelector("#gallery-prototype");
const uploadForm = document.querySelector("#upload-form");
const uploadButton = document.querySelector("#upload-submit");
const uploadStatus = document.querySelector("#upload-status");
const fileRefresh = document.querySelector("#file-refresh");
const filesElement = document.querySelector("#files");
const cleanupExpiredButton = document.querySelector("#cleanup-expired");
const storagePersonal = document.querySelector("#storage-personal");
const storageWorkspace = document.querySelector("#storage-workspace");
const storageExpired = document.querySelector("#storage-expired");
const serverStatus = document.querySelector("#server-status");
const serverStatusText = document.querySelector("#server-status-text");
const labServerContent = document.querySelector("#lab-server-content");
const labServerCover = document.querySelector("#lab-server-cover");

let currentUser = null;
let serverOnline = null;

function setServerState(state) {
    const online = state === "online";
    serverStatus.className = `server-status server-${state}`;
    serverStatusText.textContent = online ? "Online" : state === "offline" ? "Offline" : "Checking…";
    labServerContent.hidden = !online;
    labServerCover.hidden = online;

    const cameOnline = online && serverOnline !== true;
    serverOnline = online;
    if (cameOnline) {
        void loadSession();
        void loadMessages();
        void loadPresence();
    }
}

async function checkServerHealth() {
    const controller = new AbortController();
    const timeout = window.setTimeout(() => controller.abort(), 4000);

    try {
        const response = await apiFetch("/api/health", {
            cache: "no-store",
            signal: controller.signal,
        });
        if (!response.ok) throw new Error();
        setServerState("online");
    } catch (_error) {
        setServerState("offline");
    } finally {
        window.clearTimeout(timeout);
    }
}

function formatBytes(value) {
    const bytes = Number(value);
    if (!Number.isFinite(bytes) || bytes < 1) return "0 B";
    const units = ["B", "KB", "MB", "GB", "TB"];
    const unit = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
    return `${(bytes / (1024 ** unit)).toFixed(unit === 0 ? 0 : 1)} ${units[unit]}`;
}

function resetStorageDisplay() {
    storagePersonal.textContent = "Personal: 0 B";
    storageWorkspace.textContent = "Workspace: 0 B";
    storageExpired.textContent = "Expired: 0";
}

function setUser(user) {
    currentUser = user;
    const loggedIn = Boolean(user);
    loginForm.hidden = loggedIn;
    accountPanel.hidden = !loggedIn;
    messageForm.hidden = !loggedIn;
    messageLoginRequired.hidden = loggedIn;
    fileTransfer.hidden = !loggedIn;
    cleanupExpiredButton.hidden = !user?.isAdmin;

    if (loggedIn) {
        galleryPrototype.href = apiUrl("/api/prototypes/gallery");
        accountName.textContent = user.displayName;
        void loadFiles();
        void refreshPresence();
    } else {
        galleryPrototype.removeAttribute("href");
        accountName.textContent = "";
        filesElement.replaceChildren();
        resetStorageDisplay();
        void loadPresence();
    }
}

function renderPresence(developers) {
    onlineDeveloperList.replaceChildren();
    onlineDeveloperCount.textContent = String(developers.length);

    if (developers.length === 0) {
        const empty = document.createElement("li");
        empty.className = "presence-empty";
        empty.textContent = "No developers online.";
        onlineDeveloperList.append(empty);
        return;
    }

    for (const developer of developers) {
        const item = document.createElement("li");
        item.textContent = developer.displayName;
        onlineDeveloperList.append(item);
    }
}

async function loadPresence() {
    try {
        const response = await apiFetch("/api/presence");
        const data = await readJson(response);
        if (!response.ok || !Array.isArray(data.developers)) throw new Error();
        renderPresence(data.developers);
    } catch (_error) {
        onlineDeveloperCount.textContent = "–";
        onlineDeveloperList.replaceChildren();
        const unavailable = document.createElement("li");
        unavailable.className = "presence-empty";
        unavailable.textContent = "Presence unavailable.";
        onlineDeveloperList.append(unavailable);
    }
}

async function refreshPresence() {
    if (currentUser) {
        const response = await apiFetch("/api/presence/heartbeat", { method: "POST" }).catch(() => null);
        if (response?.status === 401) {
            setUser(null);
            return;
        }
    }
    await loadPresence();
}

async function copyChecksum(checksum) {
    try {
        if (!navigator.clipboard) throw new Error();
        await navigator.clipboard.writeText(checksum);
        uploadStatus.textContent = "Checksum copied.";
    } catch (_error) {
        window.prompt("Copy SHA-256 checksum:", checksum);
    }
}

function showOfflineMessage() {
    const notice = document.createElement("p");
    const heading = document.createElement("strong");
    notice.className = "message-offline";
    heading.textContent = "The lab server is temporarily offline.";
    notice.append(heading, "The rest of the website is still available.");
    messagesElement.replaceChildren(notice);
}

function renderMessages(messages) {
    messagesElement.replaceChildren();
    if (messages.length === 0) {
        const empty = document.createElement("p");
        empty.className = "message-empty";
        empty.textContent = "No messages yet. Light the first candle.";
        messagesElement.append(empty);
        return;
    }

    for (const message of messages) {
        const article = document.createElement("article");
        const header = document.createElement("div");
        const name = document.createElement("h4");
        const time = document.createElement("time");
        const body = document.createElement("p");
        article.className = "message-card";
        header.className = "message-card-header";
        name.textContent = message.name;
        time.dateTime = message.createdAt;
        time.textContent = new Date(message.createdAt).toLocaleString();
        body.textContent = message.body;
        header.append(name, time);
        article.append(header, body);
        messagesElement.append(article);
    }
}

async function loadMessages() {
    messageRefresh.disabled = true;
    try {
        const response = await apiFetch("/api/messages", { cache: "no-store" });
        if (!response.ok) throw new Error("Messages could not be loaded.");
        const data = await readJson(response);
        renderMessages(Array.isArray(data.messages) ? data.messages : []);
        messageStatus.textContent = "";
    } catch (error) {
        showOfflineMessage();
        messageStatus.textContent = error.message;
    } finally {
        messageRefresh.disabled = false;
    }
}

async function loadSession() {
    try {
        const response = await apiFetch("/api/auth/me", { cache: "no-store" });
        if (!response.ok) throw new Error();
        const data = await readJson(response);
        setUser(data.user || null);
        authStatus.textContent = "";
    } catch (_error) {
        setUser(null);
        authStatus.textContent = "The lab server is temporarily offline.";
    }
}

async function downloadFile(id, name, button) {
    button.disabled = true;
    uploadStatus.textContent = `Downloading ${name}…`;

    try {
        const response = await apiFetch(`/api/files/${encodeURIComponent(id)}/download`, {
            cache: "no-store",
        });
        if (response.status === 401) {
            setUser(null);
            throw new Error("Log in again to download this file.");
        }
        if (!response.ok) {
            const data = await readJson(response);
            throw new Error(data.error || "File could not be downloaded.");
        }

        const objectUrl = URL.createObjectURL(await response.blob());
        const downloadLink = document.createElement("a");
        downloadLink.href = objectUrl;
        downloadLink.download = name;
        downloadLink.hidden = true;
        document.body.append(downloadLink);
        downloadLink.click();
        downloadLink.remove();
        window.setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
        uploadStatus.textContent = "Download started.";
    } catch (error) {
        uploadStatus.textContent = error.message || "The download could not reach the lab server.";
    } finally {
        button.disabled = false;
    }
}

function renderFiles(files) {
    filesElement.replaceChildren();
    if (files.length === 0) {
        const empty = document.createElement("p");
        empty.className = "message-empty";
        empty.textContent = "No shared files yet.";
        filesElement.append(empty);
        return;
    }

    for (const file of files) {
        const article = document.createElement("article");
        const details = document.createElement("div");
        const name = document.createElement("h4");
        const metadata = document.createElement("p");
        const expiration = document.createElement("p");
        const checksumRow = document.createElement("div");
        const checksum = document.createElement("code");
        const copy = document.createElement("button");
        const actions = document.createElement("div");
        const download = document.createElement("button");
        article.className = "file-card";
        name.textContent = file.name;
        metadata.textContent = `${formatBytes(file.sizeBytes)} · ${file.ownerName} · ${new Date(file.createdAt).toLocaleString()}`;
        expiration.className = file.expired ? "file-expiration file-expired" : "file-expiration";
        expiration.textContent = file.expiresAt
            ? `${file.expired ? "Expired" : "Expires"}: ${new Date(file.expiresAt).toLocaleString()}`
            : "No expiration";
        checksumRow.className = "checksum-row";
        checksum.textContent = file.sha256;
        copy.className = "copy-button";
        copy.type = "button";
        copy.textContent = "Copy SHA-256";
        copy.addEventListener("click", () => copyChecksum(file.sha256));
        checksumRow.append(checksum, copy);
        download.className = "game-link download-file-button";
        download.type = "button";
        download.textContent = "Download";
        download.addEventListener("click", () => downloadFile(file.id, file.name, download));
        actions.className = "file-actions";
        actions.append(download);

        if (file.ownedByMe || currentUser?.isAdmin) {
            const remove = document.createElement("button");
            remove.className = "delete-button";
            remove.type = "button";
            remove.textContent = "Delete";
            remove.addEventListener("click", () => deleteFile(file.id, file.name));
            actions.append(remove);
        }
        details.append(name, metadata, expiration, checksumRow);
        article.append(details, actions);
        filesElement.append(article);
    }
}

async function loadFiles() {
    if (!currentUser) return;
    fileRefresh.disabled = true;
    try {
        const response = await apiFetch("/api/files", { cache: "no-store" });
        if (response.status === 401) return setUser(null);
        if (!response.ok) throw new Error("Files could not be loaded.");
        const data = await readJson(response);
        renderFiles(Array.isArray(data.files) ? data.files : []);
        storagePersonal.textContent = `Personal: ${formatBytes(data.usageBytes)} / ${formatBytes(data.quotaBytes)}`;
        storageWorkspace.textContent = `Workspace: ${formatBytes(data.workspaceUsageBytes)} / ${formatBytes(data.workspaceLimitBytes)}`;
        storageExpired.textContent = `Expired: ${data.expiredCount}`;
        cleanupExpiredButton.disabled = Number(data.expiredCount) < 1;
        uploadStatus.textContent = "";
    } catch (error) {
        uploadStatus.textContent = error.message;
    } finally {
        fileRefresh.disabled = false;
    }
}

async function cleanupExpiredFiles() {
    if (!window.confirm("Permanently delete all expired transfer files?")) return;
    cleanupExpiredButton.disabled = true;
    uploadStatus.textContent = "Cleaning expired files…";
    let filesReloaded = false;
    try {
        const response = await apiFetch("/api/files/expired", { method: "DELETE" });
        const data = await readJson(response);
        if (response.status === 401) setUser(null);
        if (!response.ok) {
            uploadStatus.textContent = data.error || "Cleanup failed.";
            return;
        }
        uploadStatus.textContent = `Removed ${data.removed} expired file(s).`;
        await loadFiles();
        filesReloaded = true;
    } catch (_error) {
        uploadStatus.textContent = "Cleanup could not reach the lab server.";
    } finally {
        if (!filesReloaded) cleanupExpiredButton.disabled = false;
    }
}

async function deleteFile(id, name) {
    if (!window.confirm(`Delete ${name}? This cannot be undone.`)) return;
    try {
        const response = await apiFetch(`/api/files/${encodeURIComponent(id)}`, { method: "DELETE" });
        if (response.status === 401) {
            setUser(null);
            uploadStatus.textContent = "Log in again to delete this file.";
            return;
        }
        if (!response.ok) {
            const data = await readJson(response);
            uploadStatus.textContent = data.error || "File could not be deleted.";
            return;
        }
        uploadStatus.textContent = "File deleted.";
        await loadFiles();
    } catch (_error) {
        uploadStatus.textContent = "The delete request could not reach the lab server.";
    }
}

loginForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    loginButton.disabled = true;
    authStatus.textContent = "Logging in…";
    const formData = new FormData(loginForm);
    try {
        const response = await apiFetch("/api/auth/login", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({
                username: formData.get("username"),
                password: formData.get("password"),
            }),
        });
        const data = await readJson(response);
        if (!response.ok) {
            authStatus.textContent = data.error || "Login failed.";
            return;
        }
        loginForm.reset();
        authStatus.textContent = "";
        setUser(data.user);
    } catch (_error) {
        authStatus.textContent = "The lab server is temporarily offline.";
    } finally {
        loginButton.disabled = false;
    }
});

logoutButton.addEventListener("click", async () => {
    await apiFetch("/api/auth/logout", { method: "POST" }).catch(() => {});
    setUser(null);
    authStatus.textContent = "Logged out.";
});

messageForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    messageSubmit.disabled = true;
    messageStatus.textContent = "Posting…";
    const formData = new FormData(messageForm);
    try {
        const response = await apiFetch("/api/messages", {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ body: formData.get("body") }),
        });
        const data = await readJson(response);
        if (response.status === 401) setUser(null);
        if (!response.ok) {
            messageStatus.textContent = data.error || "Message could not be posted.";
            return;
        }
        messageForm.reset();
        await loadMessages();
    } catch (_error) {
        messageStatus.textContent = "The lab server is temporarily offline.";
    } finally {
        messageSubmit.disabled = false;
    }
});

uploadForm.addEventListener("submit", async (event) => {
    event.preventDefault();
    uploadButton.disabled = true;
    uploadStatus.textContent = "Uploading…";
    try {
        const response = await apiFetch("/api/files", {
            method: "POST",
            body: new FormData(uploadForm),
        });
        const data = await readJson(response);
        if (response.status === 401) setUser(null);
        if (!response.ok) {
            uploadStatus.textContent = data.error || "Upload failed.";
            return;
        }
        uploadForm.reset();
        uploadStatus.textContent = "Upload complete.";
        await loadFiles();
    } catch (_error) {
        uploadStatus.textContent = "The upload could not reach the lab server.";
    } finally {
        uploadButton.disabled = false;
    }
});

messageRefresh.addEventListener("click", loadMessages);
fileRefresh.addEventListener("click", loadFiles);
cleanupExpiredButton.addEventListener("click", cleanupExpiredFiles);
checkServerHealth();
window.setInterval(checkServerHealth, 30000);
window.setInterval(() => {
    if (serverOnline) void refreshPresence();
}, 30000);
