(() => {
    const THEME_STORAGE_KEY = "markeditor-theme";
    const FOLDER_STORAGE_KEY = "markeditor-article-last-folder";
    const ARTICLE_STORAGE_KEY = "markeditor-last-article";
    const ARTICLE_FILTER_STORAGE_KEY = "markeditor-article-status-filter";
    const FOLDER_DB_NAME = "markeditor-article";
    const FOLDER_STORE_NAME = "handles";
    const FOLDER_HANDLE_KEY = "last-folder";
    const DARK_THEME = "dark";
    const LIGHT_THEME = "light";
    const FRONTMATTER_STATUS_OPTIONS = ["backlog", "todo", "draft", "ready", "scheduled", "published"];

    const root = document.documentElement;
    const themeToggle = document.querySelector("[data-theme-toggle]");
    const themeIcon = document.querySelector("[data-theme-icon]");
    const newArticleButton = document.querySelector("[data-new-article]");
    const openFolderButton = document.querySelector("[data-open-folder]");
    const articleTitleFilter = document.querySelector("[data-article-title-filter]");
    const articleFilter = document.querySelector("[data-article-filter]");
    const articleListContainer = document.querySelector("[data-article-list]");
    const appMain = document.querySelector(".app-main");
    const systemTheme = window.matchMedia("(prefers-color-scheme: dark)");
    let currentArticles = [];
    let currentDirectoryHandle = null;
    let selectedArticlePath = null;
    let selectedArticleTitleFilter = "";
    let selectedArticleFilter = "all";

    const getStoredTheme = () => localStorage.getItem(THEME_STORAGE_KEY);

    const openHandleStore = () =>
        new Promise((resolve, reject) => {
            const request = indexedDB.open(FOLDER_DB_NAME, 1);

            request.onupgradeneeded = () => request.result.createObjectStore(FOLDER_STORE_NAME);
            request.onsuccess = () => resolve(request.result);
            request.onerror = () => reject(request.error);
        });

    const runHandleTransaction = async (mode, operation) => {
        const database = await openHandleStore();

        try {
            return await new Promise((resolve, reject) => {
                const transaction = database.transaction(FOLDER_STORE_NAME, mode);
                const request = operation(transaction.objectStore(FOLDER_STORE_NAME));

                request.onsuccess = () => resolve(request.result);
                request.onerror = () => reject(request.error);
            });
        } finally {
            database.close();
        }
    };

    const saveLastFolder = async (directoryHandle) => {
        try {
            await runHandleTransaction("readwrite", (store) => store.put(directoryHandle, FOLDER_HANDLE_KEY));
            localStorage.setItem(FOLDER_STORAGE_KEY, directoryHandle.name);
        } catch (error) {
            console.error(error);
        }
    };

    const getLastFolderHandle = async () => {
        if (!localStorage.getItem(FOLDER_STORAGE_KEY)) {
            return null;
        }

        return (await runHandleTransaction("readonly", (store) => store.get(FOLDER_HANDLE_KEY))) ?? null;
    };

    const saveLastArticle = (articlePath) => localStorage.setItem(ARTICLE_STORAGE_KEY, articlePath);
    const clearLastArticle = () => localStorage.removeItem(ARTICLE_STORAGE_KEY);
    const getLastArticle = () => localStorage.getItem(ARTICLE_STORAGE_KEY);

    const decodeQueryFile = (value) => {
        const normalizedValue = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
        const binary = atob(normalizedValue);
        const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
        return new TextDecoder().decode(bytes);
    };

    const getFileName = (filePath) => filePath.replace(/[\\/]+$/, "").split(/[\\/]/).pop();

    const getStoredArticleFilter = () => {
        const storedFilter = localStorage.getItem(ARTICLE_FILTER_STORAGE_KEY);

        return ["all", ...FRONTMATTER_STATUS_OPTIONS].includes(storedFilter) ? storedFilter : "all";
    };

    const getPreferredTheme = () => {
        const storedTheme = getStoredTheme();

        if (storedTheme === DARK_THEME || storedTheme === LIGHT_THEME) {
            return storedTheme;
        }

        return systemTheme.matches ? DARK_THEME : LIGHT_THEME;
    };

    const updateThemeControl = (theme) => {
        const isDark = theme === DARK_THEME;
        const actionLabel = isDark ? "Ativar tema claro" : "Ativar tema escuro";

        themeToggle.setAttribute("aria-label", actionLabel);
        themeToggle.setAttribute("title", actionLabel);
        themeToggle.setAttribute("aria-pressed", String(isDark));
        themeIcon.className = isDark ? "ri-sun-line" : "ri-moon-line";
    };

    const applyTheme = (theme, persist = false) => {
        const isDark = theme === DARK_THEME;

        root.classList.toggle(DARK_THEME, isDark);
        root.dataset.theme = theme;
        root.style.colorScheme = theme;
        updateThemeControl(theme);

        if (persist) {
            localStorage.setItem(THEME_STORAGE_KEY, theme);
        }
    };

    const toggleTheme = () => {
        const nextTheme = root.classList.contains(DARK_THEME) ? LIGHT_THEME : DARK_THEME;
        applyTheme(nextTheme, true);
    };

    const handleSystemThemeChange = () => {
        if (!getStoredTheme()) {
            applyTheme(systemTheme.matches ? DARK_THEME : LIGHT_THEME);
        }
    };

    const initializeTheme = () => {
        if (!themeToggle || !themeIcon) {
            return;
        }

        applyTheme(getPreferredTheme());
        themeToggle.addEventListener("click", toggleTheme);
        systemTheme.addEventListener("change", handleSystemThemeChange);
    };

    const resetMainMessage = (text = "Nenhum arquivo carregado") => {
        if (!appMain) {
            return;
        }

        const message = document.createElement("p");
        message.className = "empty-message";
        message.textContent = text;

        appMain.replaceChildren(message);
    };

    const showLoadError = (reason) => {
        articleListContainer?.replaceChildren();
        currentArticles = [];
        selectedArticlePath = null;
        clearLastArticle();
        resetMainMessage(`Não foi possível abrir a pasta. ${reason}.`);
    };

    const escapeMarkdownText = (text) => text.replace(/[\\`*_[\]{}<>]/g, "\\$&");

    const serializeInlineMarkdown = (node) => {
        if (node.nodeType === Node.TEXT_NODE) {
            return escapeMarkdownText(node.nodeValue);
        }

        if (node.nodeType !== Node.ELEMENT_NODE) {
            return "";
        }

        const content = [...node.childNodes].map(serializeInlineMarkdown).join("");
        const tagName = node.tagName.toLowerCase();

        if (tagName === "strong" || tagName === "b") return `**${content}**`;
        if (tagName === "em" || tagName === "i") return `*${content}*`;
        if (tagName === "u") return `<u>${content}</u>`;
        if (tagName === "code") return `\`${node.textContent}\``;
        if (tagName === "br") return "\n";
        if (tagName === "a") return `[${content}](${node.getAttribute("href") ?? ""})`;
        if (tagName === "img") return `![${node.getAttribute("alt") ?? "imagem"}](${node.getAttribute("src") ?? ""})`;

        return content;
    };

    const inlineContentFromCell = (cell) => [...cell.childNodes].map(serializeInlineMarkdown).join("").trim();
    const formatTableRow = (cells) => `| ${cells.join(" | ")} |`;

    const serializeMarkdownNode = (node, listDepth = 0) => {
        if (node.nodeType === Node.TEXT_NODE) {
            return node.nodeValue.trim() ? escapeMarkdownText(node.nodeValue) : "";
        }

        if (node.nodeType !== Node.ELEMENT_NODE) {
            return "";
        }

        const tagName = node.tagName.toLowerCase();
        const inlineContent = () => [...node.childNodes].map(serializeInlineMarkdown).join("").trim();

        if (/^h[1-6]$/.test(tagName)) return `${"#".repeat(Number(tagName[1]))} ${inlineContent()}\n\n`;
        if (tagName === "p") return `${inlineContent()}\n\n`;
        if (tagName === "blockquote") return `${inlineContent().split("\n").map((line) => `> ${line}`).join("\n")}\n\n`;
        if (tagName === "pre") return `\`\`\`\n${node.textContent}\n\`\`\`\n\n`;
        if (tagName === "hr") return "---\n\n";
        if (tagName === "ul" || tagName === "ol") {
            const items = [...node.children].filter((child) => child.tagName.toLowerCase() === "li");
            return `${items.map((item, index) => {
                const marker = tagName === "ol" ? `${index + 1}.` : "-";
                return `${"  ".repeat(listDepth)}${marker} ${[...item.childNodes].map(serializeInlineMarkdown).join("").trim()}`;
            }).join("\n")}\n\n`;
        }
        if (tagName === "table") {
            const rows = [...node.querySelectorAll("tr")].map((row) => [...row.children].map((cell) => inlineContentFromCell(cell)));
            if (!rows.length) return "";
            const header = rows[0];
            const divider = header.map(() => "---");
            return `${formatTableRow(header)}\n${formatTableRow(divider)}\n${rows.slice(1).map(formatTableRow).join("\n")}\n\n`;
        }

        return [...node.childNodes].map((child) => serializeMarkdownNode(child, listDepth)).join("");
    };

    const serializeEditorMarkdown = (editor) => [...editor.childNodes]
        .map((node) => serializeMarkdownNode(node))
        .join("")
        .replace(/\n{3,}/g, "\n\n")
        .trim();

    const parseFrontmatter = (content) => {
        const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);

        if (!match) {
            return {};
        }

        return match[1].split(/\r?\n/).reduce((frontmatter, line) => {
            const separatorIndex = line.indexOf(":");

            if (separatorIndex === -1) {
                return frontmatter;
            }

            const key = line.slice(0, separatorIndex).trim();
            const value = line.slice(separatorIndex + 1).trim();

            if ((key === "title" || key === "status" || key === "summary" || key === "published_at_utc") && value) {
                frontmatter[key] = value;
            }

            return frontmatter;
        }, {});
    };

    const getMarkdownBody = (content) => content.replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, "");

    const formatDateTimeLocal = (value) => {
        const date = new Date(value);

        if (Number.isNaN(date.getTime())) {
            return "";
        }

        const pad = (part) => String(part).padStart(2, "0");
        return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}T${pad(date.getHours())}:${pad(date.getMinutes())}`;
    };

    const formatUtcDateTime = (value) => value ? new Date(value).toISOString() : "";

    const encodeBase64 = (value) => {
        const bytes = new TextEncoder().encode(value);
        let binary = "";

        bytes.forEach((byte) => {
            binary += String.fromCharCode(byte);
        });

        return btoa(binary);
    };

    const stringifyFrontmatter = (frontmatter, markdownBody) => [
        "---",
        `title: ${frontmatter.title}`,
        `status: ${frontmatter.status}`,
        `summary: ${frontmatter.summary}`,
        `published_at_utc: ${frontmatter.published_at_utc ?? ""}`,
        "---",
        markdownBody,
    ].join("\n");

    const insertHtmlAtCursor = (html) => {
        document.execCommand("insertHTML", false, html);
    };

    const createMarkdownToolbar = (editor) => {
        const toolbar = document.createElement("div");
        toolbar.className = "markdown-toolbar";
        toolbar.setAttribute("role", "toolbar");
        toolbar.setAttribute("aria-label", "Ferramentas de edição Markdown");

        const addButton = (title, action, icon) => {
            const button = document.createElement("button");
            button.className = "markdown-toolbar-button";
            button.type = "button";
            button.title = title;
            button.setAttribute("aria-label", title);
            button.innerHTML = icon;
            button.addEventListener("mousedown", (event) => event.preventDefault());
            button.addEventListener("click", () => {
                editor.focus();
                action();
                editor.dispatchEvent(new Event("input", { bubbles: true }));
            });
            toolbar.append(button);
        };

        addButton("Negrito", () => document.execCommand("bold"), "<strong>B</strong>");
        addButton("Itálico", () => document.execCommand("italic"), "<em>I</em>");
        addButton("Sublinhado", () => document.execCommand("underline"), "<u>U</u>");
        addButton("Parágrafo", () => document.execCommand("formatBlock", false, "<p>"), "P");
        [1, 2, 3].forEach((level) => {
            addButton(`Cabeçalho ${level}`, () => document.execCommand("formatBlock", false, `<h${level}>`), `H${level}`);
        });
        addButton("Inserir link", () => {
            const url = window.prompt("URL do link:");
            if (url) document.execCommand("createLink", false, url);
        }, "<i class=\"ri-link\" aria-hidden=\"true\"></i>");
        addButton("Inserir imagem", () => {
            const url = window.prompt("URL da imagem:");
            if (url) insertHtmlAtCursor(`<img src="${url.replace(/"/g, "&quot;")}" alt="imagem">`);
        }, "<i class=\"ri-image-line\" aria-hidden=\"true\"></i>");
        addButton("Inserir tabela", () => {
            insertHtmlAtCursor("<table><thead><tr><th>Coluna 1</th><th>Coluna 2</th></tr></thead><tbody><tr><td>Valor</td><td>Valor</td></tr></tbody></table><p><br></p>");
        }, "<i class=\"ri-table-line\" aria-hidden=\"true\"></i>");
        addButton("Lista com marcadores", () => document.execCommand("insertUnorderedList"), "<i class=\"ri-list-unordered\" aria-hidden=\"true\"></i>");
        addButton("Lista numerada", () => document.execCommand("insertOrderedList"), "<i class=\"ri-list-ordered\" aria-hidden=\"true\"></i>");

        return toolbar;
    };

    const renderMarkdown = (editor, markdown) => {
        editor.innerHTML = window.marked
            ? marked.parse(markdown, { gfm: true, breaks: true })
            : markdown.replace(/</g, "&lt;").replace(/>/g, "&gt;");
    };

    const requestWritePermission = async (fileHandle) => {
        const options = { mode: "readwrite" };

        if ((await fileHandle.queryPermission(options)) === "granted") {
            return true;
        }

        return (await fileHandle.requestPermission(options)) === "granted";
    };

    const getArticleParentHandle = async (article) => {
        let directoryHandle = currentDirectoryHandle;

        for (const directoryName of article.parentPath ? article.parentPath.split("/") : []) {
            directoryHandle = await directoryHandle.getDirectoryHandle(directoryName);
        }

        return directoryHandle;
    };

    const deleteArticle = async (article, deleteButton) => {
        if (!window.confirm(`Deseja realmente excluir o arquivo "${article.name}"?`)) {
            return;
        }

        deleteButton.disabled = true;

        try {
            if (!(await requestWritePermission(currentDirectoryHandle))) {
                throw new Error("Permissão de escrita negada");
            }

            const parentHandle = await getArticleParentHandle(article);
            await parentHandle.removeEntry(article.name);
            clearLastArticle();
            await loadDirectory(currentDirectoryHandle);
        } catch (error) {
            console.error(error);
            window.alert(`Não foi possível excluir o arquivo. ${error.message || "Erro inesperado"}.`);
            deleteButton.disabled = false;
        }
    };

    const createArticleStatus = (statusValue) => {
        if (!FRONTMATTER_STATUS_OPTIONS.includes(statusValue)) {
            return null;
        }

        const statusGroup = document.createElement("span");
        statusGroup.className = "sidebar-player-section-state-group";

        const statusDot = document.createElement("span");
        statusDot.className = `sidebar-player-section-state-dot sidebar-player-section-state-dot-${statusValue}`;
        statusDot.setAttribute("aria-hidden", "true");

        const status = document.createElement("span");
        status.className = "sidebar-player-section-state";
        status.textContent = statusValue;

        statusGroup.append(statusDot, status);
        return statusGroup;
    };

    const getArticleDisplayTitle = (article) => article.frontmatter?.title?.trim() || article.name;
    const normalizeSearchText = (text) => text.normalize("NFD").replace(/[\u0300-\u036f]/g, "").toLocaleLowerCase("pt-BR");

    const renderArticleList = (articles) => {
        if (!articleListContainer) {
            return;
        }

        const titleFilter = selectedArticleTitleFilter.trim();
        const normalizedTitleFilter = titleFilter.length >= 2 ? normalizeSearchText(titleFilter) : "";
        const filteredArticles = articles.filter((article) => {
            const matchesStatus = selectedArticleFilter === "all"
                || article.frontmatter?.status?.trim() === selectedArticleFilter;
            const matchesTitle = !normalizedTitleFilter
                || normalizeSearchText(getArticleDisplayTitle(article)).includes(normalizedTitleFilter);

            return matchesStatus && matchesTitle;
        });

        if (!filteredArticles.length) {
            const message = document.createElement("p");
            message.className = "sidebar-empty-message";
            message.textContent = selectedArticleFilter === "all" && !normalizedTitleFilter
                ? "Nenhum .md encontrado"
                : "Nenhum artigo encontrado";
            articleListContainer.replaceChildren(message);
            return;
        }

        const list = document.createElement("ul");
        list.className = "article-file-list";

        filteredArticles.forEach((article) => {
            const item = document.createElement("li");
            item.title = article.path;

            const button = document.createElement("button");
            button.className = "article-file-button";
            button.type = "button";
            button.dataset.articlePath = article.path;

            if (article.path === selectedArticlePath) {
                button.classList.add("article-file-button-active");
            }

            const icon = document.createElement("i");
            icon.className = "ri-file-text-line";
            icon.setAttribute("aria-hidden", "true");

            const details = document.createElement("span");
            details.className = "article-file-details";

            const name = document.createElement("span");
            name.className = "article-file-name";
            name.textContent = getArticleDisplayTitle(article);

            const path = document.createElement("span");
            path.className = "article-file-path";
            path.textContent = article.name;

            details.append(name, path);
            const articleStatus = createArticleStatus(article.frontmatter?.status?.trim());

            if (articleStatus) {
                details.append(articleStatus);
            }

            button.append(icon, details);
            item.append(button);
            list.append(item);
        });

        articleListContainer.replaceChildren(list);
    };

    const formatFileDate = (timestamp) => timestamp
        ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(timestamp))
        : "Indisponível";

    const saveArticle = async (article, editor, frontmatterFields, fileNameInput, filePathElement, modifiedValue, status, saveButton) => {
        saveButton.disabled = true;
        status.textContent = "Salvando...";

        try {
            if (!(await requestWritePermission(article.fileHandle))) {
                throw new Error("Permissão de escrita negada");
            }

            const nextName = fileNameInput.value.trim();

            if (!nextName || nextName.includes("/") || nextName.includes("\\")) {
                throw new Error("Nome de arquivo inválido");
            }

            const nextFrontmatter = Object.fromEntries(
                [...frontmatterFields.entries()].map(([key, input]) => [key, input.value.trim()]),
            );
            nextFrontmatter.published_at_utc = formatUtcDateTime(nextFrontmatter.published_at_utc);
            const nextContent = stringifyFrontmatter(nextFrontmatter, serializeEditorMarkdown(editor));

            if (nextName !== article.name) {
                if (typeof article.fileHandle.move !== "function") {
                    throw new Error("Seu navegador não oferece suporte para renomear arquivos");
                }

                await article.fileHandle.move(nextName);
                article.name = nextName;
                article.path = article.parentPath ? `${article.parentPath}/${nextName}` : nextName;
                selectedArticlePath = article.path;
                filePathElement.textContent = article.name;
                filePathElement.title = article.path;
                saveLastArticle(article.path);
            }

            const writable = await article.fileHandle.createWritable();

            await writable.write(nextContent);
            await writable.close();

            article.content = nextContent;
            article.frontmatter = nextFrontmatter;
            article.lastModified = (await article.fileHandle.getFile()).lastModified;
            modifiedValue.textContent = formatFileDate(article.lastModified);
            status.textContent = "Salvo";
            renderArticleList(currentArticles);
        } catch (error) {
            console.error(error);
            status.textContent = "Erro ao salvar";
        } finally {
            saveButton.disabled = false;
        }
    };

    const renderArticleWorkspace = (article) => {
        if (!appMain) {
            return;
        }

        selectedArticlePath = article.path;
        saveLastArticle(article.path);

        const workspace = document.createElement("div");
        workspace.className = "article-workspace";

        const markdownColumn = document.createElement("section");
        markdownColumn.className = "workspace-column markdown-column article-markdown-column";

        const header = document.createElement("div");
        header.className = "article-editor-header";

        const markdownTitle = document.createElement("h2");
        markdownTitle.className = "workspace-column-title";
        markdownTitle.textContent = getArticleDisplayTitle(article);

        const markdownPath = document.createElement("span");
        markdownPath.className = "article-editor-path";
        markdownPath.textContent = article.name;
        markdownPath.title = article.path;

        header.append(markdownTitle, markdownPath);

        const frontmatterColumn = document.createElement("section");
        frontmatterColumn.className = "workspace-column frontmatter-column";

        const frontmatterSection = document.createElement("div");
        frontmatterSection.className = "frontmatter-section";
        const frontmatterTitle = document.createElement("h2");
        frontmatterTitle.className = "workspace-column-title";
        frontmatterTitle.textContent = "Frontmatter";

        const frontmatterFields = new Map();
        const frontmatterFieldList = document.createElement("div");
        frontmatterFieldList.className = "frontmatter-fields";

        const titleField = document.createElement("label");
        titleField.className = "frontmatter-field";
        const titleLabel = document.createElement("span");
        titleLabel.textContent = "title";
        const titleInput = document.createElement("input");
        titleInput.type = "text";
        titleInput.maxLength = 60;
        titleInput.value = article.frontmatter.title ?? "";
        const titleCount = document.createElement("span");
        titleCount.className = "frontmatter-character-count";
        const updateTitleCount = () => {
            titleCount.textContent = `${titleInput.value.length}/60 caracteres`;
        };
        titleInput.addEventListener("input", updateTitleCount);
        updateTitleCount();
        titleField.append(titleLabel, titleInput, titleCount);
        frontmatterFields.set("title", titleInput);

        const statusField = document.createElement("label");
        statusField.className = "frontmatter-field";
        const statusLabel = document.createElement("span");
        statusLabel.textContent = "status";
        const statusInput = document.createElement("select");
        const emptyStatusOption = document.createElement("option");
        emptyStatusOption.value = "";
        emptyStatusOption.textContent = "Selecione o status";
        statusInput.append(emptyStatusOption);
        FRONTMATTER_STATUS_OPTIONS.forEach((optionValue) => {
            const option = document.createElement("option");
            option.value = optionValue;
            option.textContent = optionValue;
            statusInput.append(option);
        });
        statusInput.value = article.frontmatter.status ?? "";
        statusField.append(statusLabel, statusInput);
        frontmatterFields.set("status", statusInput);

        const summaryField = document.createElement("label");
        summaryField.className = "frontmatter-field";
        const summaryLabel = document.createElement("span");
        summaryLabel.textContent = "summary";
        const summaryInput = document.createElement("textarea");
        summaryInput.maxLength = 160;
        summaryInput.rows = 3;
        summaryInput.value = article.frontmatter.summary ?? "";
        const summaryCount = document.createElement("span");
        summaryCount.className = "frontmatter-character-count";
        const updateSummaryCount = () => {
            summaryCount.textContent = `${summaryInput.value.length}/160 caracteres`;
        };
        summaryInput.addEventListener("input", updateSummaryCount);
        updateSummaryCount();
        summaryField.append(summaryLabel, summaryInput, summaryCount);
        frontmatterFields.set("summary", summaryInput);

        frontmatterFieldList.append(titleField, statusField, summaryField);

        const publishedAtField = document.createElement("label");
        publishedAtField.className = "frontmatter-field";
        const publishedAtLabel = document.createElement("span");
        publishedAtLabel.textContent = "published_at_utc";
        const publishedAtInput = document.createElement("input");
        publishedAtInput.type = "datetime-local";
        publishedAtInput.value = formatDateTimeLocal(article.frontmatter.published_at_utc);
        publishedAtField.append(publishedAtLabel, publishedAtInput);
        frontmatterFields.set("published_at_utc", publishedAtInput);
        frontmatterFieldList.append(publishedAtField);

        const frontmatterHint = document.createElement("p");
        frontmatterHint.className = "frontmatter-hint";
        frontmatterHint.textContent = "Campos vazios serão mantidos no frontmatter.";
        frontmatterSection.append(frontmatterTitle, frontmatterFieldList, frontmatterHint);

        const fileDetails = document.createElement("div");
        fileDetails.className = "article-file-details-panel";
        const fileDetailsTitle = document.createElement("h2");
        fileDetailsTitle.className = "workspace-column-title";
        fileDetailsTitle.textContent = "Arquivo";

        const fileNameField = document.createElement("label");
        fileNameField.className = "frontmatter-field";
        const fileNameLabel = document.createElement("span");
        fileNameLabel.textContent = "Nome do arquivo";
        const fileNameInput = document.createElement("input");
        fileNameInput.type = "text";
        fileNameInput.value = article.name;
        fileNameInput.autocomplete = "off";
        fileNameField.append(fileNameLabel, fileNameInput);

        const fileMetadata = document.createElement("dl");
        fileMetadata.className = "article-file-metadata";
        const creationDate = document.createElement("div");
        const creationLabel = document.createElement("dt");
        creationLabel.textContent = "Criado em";
        const creationValue = document.createElement("dd");
        creationValue.textContent = "Indisponível";
        creationDate.append(creationLabel, creationValue);
        const modifiedDate = document.createElement("div");
        const modifiedLabel = document.createElement("dt");
        modifiedLabel.textContent = "Última alteração";
        const modifiedValue = document.createElement("dd");
        modifiedValue.textContent = formatFileDate(article.lastModified);
        modifiedDate.append(modifiedLabel, modifiedValue);
        fileMetadata.append(creationDate, modifiedDate);
        fileDetails.append(fileDetailsTitle, fileNameField, fileMetadata);
        frontmatterColumn.append(frontmatterSection, fileDetails);

        const markdownEditor = document.createElement("div");
        markdownEditor.className = "markdown-content markdown-body";
        markdownEditor.contentEditable = "true";
        markdownEditor.setAttribute("role", "textbox");
        markdownEditor.setAttribute("aria-multiline", "true");
        markdownEditor.setAttribute("aria-label", "Conteúdo Markdown");
        renderMarkdown(markdownEditor, getMarkdownBody(article.content));

        const markdownToolbar = createMarkdownToolbar(markdownEditor);
        const markdownActions = document.createElement("div");
        markdownActions.className = "workspace-column-actions";
        const markdownStatus = document.createElement("span");
        markdownStatus.className = "workspace-save-status";
        markdownStatus.setAttribute("aria-live", "polite");
        const markdownDeleteButton = document.createElement("button");
        markdownDeleteButton.className = "workspace-delete-button";
        markdownDeleteButton.type = "button";
        markdownDeleteButton.textContent = "DELETE";
        markdownDeleteButton.addEventListener("click", () => deleteArticle(article, markdownDeleteButton));
        const markdownSaveButton = document.createElement("button");
        markdownSaveButton.className = "workspace-save-button";
        markdownSaveButton.type = "button";
        markdownSaveButton.textContent = "SAVE";
        markdownSaveButton.addEventListener("click", () => saveArticle(article, markdownEditor, frontmatterFields, fileNameInput, markdownPath, modifiedValue, markdownStatus, markdownSaveButton));
        const markdownPublishButton = document.createElement("button");
        markdownPublishButton.className = "workspace-publish-button";
        markdownPublishButton.type = "button";
        markdownPublishButton.textContent = "PUBLISH";
        markdownPublishButton.addEventListener("click", () => {
            const encodedPath = encodeURIComponent(encodeBase64(article.path));
            window.location.href = `publish.html?file=${encodedPath}`;
        });
        const markdownActionsSpacer = document.createElement("span");
        markdownActionsSpacer.className = "workspace-actions-spacer";
        markdownActions.append(markdownDeleteButton, markdownActionsSpacer, markdownStatus, markdownSaveButton, markdownPublishButton);
        markdownColumn.append(header, markdownToolbar, markdownEditor, markdownActions);
        workspace.append(frontmatterColumn, markdownColumn);
        appMain.replaceChildren(workspace);
        renderArticleList(currentArticles);
    };

    const readMarkdownFiles = async (directoryHandle, parentPath = "") => {
        const articles = [];

        for await (const [name, handle] of directoryHandle.entries()) {
            const path = parentPath ? `${parentPath}/${name}` : name;

            if (handle.kind === "directory") {
                articles.push(...await readMarkdownFiles(handle, path));
                continue;
            }

            if (!name.toLowerCase().endsWith(".md")) {
                continue;
            }

            const file = await handle.getFile();
            const content = await file.text();

            articles.push({
                name,
                path,
                content,
                frontmatter: parseFrontmatter(content),
                fileHandle: handle,
                parentPath,
                lastModified: file.lastModified,
            });
        }

        return articles.sort((firstArticle, secondArticle) => {
            const titleComparison = getArticleDisplayTitle(firstArticle).localeCompare(
                getArticleDisplayTitle(secondArticle),
                "pt-BR",
                { sensitivity: "base" },
            );

            return titleComparison || firstArticle.name.localeCompare(secondArticle.name, "pt-BR", { sensitivity: "base" });
        });
    };

    const restoreSelectedArticle = () => {
        const lastArticlePath = getLastArticle();

        if (!lastArticlePath) {
            return false;
        }

        const article = currentArticles.find((currentArticle) => currentArticle.path === lastArticlePath);

        if (!article) {
            clearLastArticle();
            return false;
        }

        renderArticleWorkspace(article);
        return true;
    };

    const loadDirectory = async (directoryHandle, { restoreArticle = false } = {}) => {
        try {
            currentArticles = await readMarkdownFiles(directoryHandle);
        } catch (error) {
            console.error(error);
            showLoadError(error.message || "Erro ao ler arquivos Markdown");
            return false;
        }

        currentDirectoryHandle = directoryHandle;
        selectedArticlePath = null;
        renderArticleList(currentArticles);

        if (!currentArticles.length) {
            resetMainMessage("Nenhum arquivo .md encontrado");
            return true;
        }

        if (!restoreArticle || !restoreSelectedArticle()) {
            renderArticleWorkspace(currentArticles[0]);
        }

        return true;
    };

    const selectQueryFile = () => {
        const encodedFile = new URLSearchParams(window.location.search).get("file");

        if (!encodedFile) {
            return;
        }

        let filePath;

        try {
            filePath = decodeQueryFile(encodedFile);
        } catch (error) {
            console.error(error);
            window.alert(`File not file + ${encodedFile}`);
            return;
        }

        const fileName = getFileName(filePath);
        const article = currentArticles.find((currentArticle) => currentArticle.name === fileName);

        if (!article) {
            window.alert(`File not file + ${filePath}`);
            return;
        }

        renderArticleWorkspace(article);
    };

    const createArticle = async () => {
        if (!currentDirectoryHandle) {
            resetMainMessage("Abra uma pasta antes de criar um artigo.");
            return;
        }

        const fileName = `${crypto.randomUUID()}.md`;

        try {
            if (!(await requestWritePermission(currentDirectoryHandle))) {
                throw new Error("Permissão de escrita negada");
            }

            try {
                await currentDirectoryHandle.getFileHandle(fileName);
                throw new Error("Não foi possível gerar um nome de arquivo único");
            } catch (error) {
                if (error.name !== "NotFoundError") {
                    throw error;
                }
            }

            const fileHandle = await currentDirectoryHandle.getFileHandle(fileName, { create: true });
            const writable = await fileHandle.createWritable();
            const content = [
                "---",
                "title: New article",
                "status: draft",
                "sumary:",
                "published_at_utc:",
                "---",
                "",
            ].join("\n");

            await writable.write(content);
            await writable.close();

            selectedArticleFilter = "all";
            articleFilter.value = selectedArticleFilter;
            localStorage.setItem(ARTICLE_FILTER_STORAGE_KEY, selectedArticleFilter);
            saveLastArticle(fileName);
            await loadDirectory(currentDirectoryHandle, { restoreArticle: true });
        } catch (error) {
            console.error(error);
            resetMainMessage(`Não foi possível criar o artigo. ${error.message || "Erro inesperado"}.`);
        }
    };

    const openFolder = async () => {
        if (!window.showDirectoryPicker) {
            resetMainMessage("Seu navegador não oferece suporte para abrir pastas.");
            return;
        }

        try {
            const directoryHandle = await window.showDirectoryPicker({ mode: "readwrite" });
            const loaded = await loadDirectory(directoryHandle);

            if (loaded) {
                await saveLastFolder(directoryHandle);
                selectQueryFile();
            }
        } catch (error) {
            if (error.name !== "AbortError") {
                console.error(error);
                showLoadError(error.message || "Erro inesperado");
            }
        }
    };

    const selectArticle = (event) => {
        const articleButton = event.target.closest("[data-article-path]");

        if (!articleButton) {
            return;
        }
        const article = currentArticles.find((currentArticle) => currentArticle.path === articleButton.dataset.articlePath);

        if (article) {
            renderArticleWorkspace(article);
        }
    };

    const initializeLastFolder = async () => {
        try {
            const directoryHandle = await getLastFolderHandle();

            if (directoryHandle) {
                await loadDirectory(directoryHandle, { restoreArticle: true });
                selectQueryFile();
            }
        } catch (error) {
            console.error(error);
        }
    };

    selectedArticleFilter = getStoredArticleFilter();
    articleTitleFilter?.addEventListener("input", () => {
        selectedArticleTitleFilter = articleTitleFilter.value;
        renderArticleList(currentArticles);
    });
    if (articleFilter) {
        articleFilter.value = selectedArticleFilter;
        articleFilter.addEventListener("change", () => {
            selectedArticleFilter = articleFilter.value;
            localStorage.setItem(ARTICLE_FILTER_STORAGE_KEY, selectedArticleFilter);
            renderArticleList(currentArticles);
        });
    }

    initializeTheme();
    newArticleButton?.addEventListener("click", createArticle);
    openFolderButton?.addEventListener("click", openFolder);
    articleListContainer?.addEventListener("click", selectArticle);
    initializeLastFolder().then(selectQueryFile);
})();