(() => {
    const THEME_STORAGE_KEY = "markeditor-theme";
    const FOLDER_STORAGE_KEY = "markeditor-last-folder";
    const LECTURE_STORAGE_KEY = "markeditor-last-lecture";
    const FOLDER_DB_NAME = "markeditor";
    const FOLDER_STORE_NAME = "handles";
    const FOLDER_HANDLE_KEY = "last-folder";
    const DARK_THEME = "dark";
    const LIGHT_THEME = "light";

    const root = document.documentElement;
    const themeToggle = document.querySelector("[data-theme-toggle]");
    const themeIcon = document.querySelector("[data-theme-icon]");
    const openFolderButton = document.querySelector("[data-open-folder]");
    const sectionListContainer = document.querySelector("[data-section-list]");
    const appMain = document.querySelector(".app-main");
    let currentSections = [];
    let selectedLectureKey = null;
    const systemTheme = window.matchMedia("(prefers-color-scheme: dark)");
    const NUMERIC_FRONTMATTER_FIELDS = ["organization_id", "id", "duration_in_seconds", "sort_order"];
    const CONTENT_TYPE_OPTIONS = [
        "course",
        "path",
        "formation",
        "article",
        "ibook",
        "audio_book",
        "paper",
        "mentorship",
        "consulting_service",
        "event",
        "membership",
        "subscription",
        "masterclass",
        "deepdive",
        "lecture",
        "section",
        "video",
    ];
    const STATE_OPTIONS = ["draft", "published", "archived"];
    const CONTENT_LEVEL_OPTIONS = ["beginner", "intermediate", "advanced"];
    const DEFAULT_LANGUAGE_OPTIONS = ["pt-br", "en-us", "it-it", "es-es"];
    const REQUIRED_FRONTMATTER_FIELDS = [
        "organization_id",
        "id",
        "type",
        "title",
        "summary",
        "slug",
        "duration_in_seconds",
        "presentation_video_url",
        "state",
        "level",
        "sort_order",
        "default_language",
    ];
    const TEXT_FRONTMATTER_MAX_LENGTHS = {
        title: 80,
        slug: 160,
        presentation_url: 255,
        presentation_video_url: 255,
    };
    const SUMMARY_MAX_LENGTH = 160;

    const getStoredTheme = () => localStorage.getItem(THEME_STORAGE_KEY);

    // FileSystemDirectoryHandle não é serializável em localStorage, por isso o handle vai para o IndexedDB.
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

    const saveLastLecture = (lectureKey) => localStorage.setItem(LECTURE_STORAGE_KEY, lectureKey);

    const clearLastLecture = () => localStorage.removeItem(LECTURE_STORAGE_KEY);

    const getLastLecture = () => localStorage.getItem(LECTURE_STORAGE_KEY);

    const decodeQueryFile = (value) => {
        const normalizedValue = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
        const binary = atob(normalizedValue);
        const bytes = Uint8Array.from(binary, (character) => character.charCodeAt(0));
        return new TextDecoder().decode(bytes);
    };

    const getFileName = (filePath) => filePath.replace(/[\\/]+$/, "").split(/[\\/]/).pop();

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

    const parseFrontmatter = (content) => {
        const match = content.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);

        if (!match) {
            return null;
        }

        return match[1].split(/\r?\n/).reduce((frontmatter, line) => {
            const separatorIndex = line.indexOf(":");

            if (separatorIndex === -1) {
                return frontmatter;
            }

            const key = line.slice(0, separatorIndex).trim();
            const value = line.slice(separatorIndex + 1).trim();

            if (key) {
                frontmatter[key] = value;
            }

            return frontmatter;
        }, {});
    };

    const getMarkdownBody = (content) => content.replace(/^---\r?\n[\s\S]*?\r?\n---(?:\r?\n|$)/, "");

    const stringifyFrontmatter = (frontmatter, markdownBody) => {
        const frontmatterContent = Object.entries(frontmatter)
            .map(([key, value]) => `${key}: ${value}`)
            .join("\n");

        return `---\n${frontmatterContent}\n---\n${markdownBody}`;
    };

    const validateRootIndexFrontmatter = (content) => {
        const frontmatter = parseFrontmatter(content);

        if (!frontmatter) {
            return "frontmatter não encontrado";
        }

        const missingField = REQUIRED_FRONTMATTER_FIELDS.find((field) => !(field in frontmatter));

        if (missingField) {
            return `propriedade obrigatória ausente: ${missingField}`;
        }

        if (frontmatter.type !== "ibook") {
            return "type deve ser ibook";
        }

        return null;
    };

    const validateContentIndexFrontmatter = (content, requiredType = null) => {
        const frontmatter = parseFrontmatter(content);

        if (!frontmatter) {
            return {
                frontmatter: null,
                error: "frontmatter não encontrado",
            };
        }

        if (!frontmatter.type) {
            return {
                frontmatter: null,
                error: "propriedade obrigatória ausente: type",
            };
        }

        if (requiredType && frontmatter.type !== requiredType) {
            return {
                frontmatter: null,
                error: `type deve ser ${requiredType}`,
            };
        }

        if (!frontmatter.title) {
            return {
                frontmatter: null,
                error: "propriedade obrigatória ausente: title",
            };
        }

        if (!frontmatter.state) {
            return {
                frontmatter: null,
                error: "propriedade obrigatória ausente: state",
            };
        }

        return { frontmatter, error: null };
    };

    const validateSectionIndexFrontmatter = (content) => validateContentIndexFrontmatter(content, "section");

    const validateLectureIndexFrontmatter = (content) => validateContentIndexFrontmatter(content);

    const resetMainMessage = () => {
        if (!appMain) {
            return;
        }

        const message = document.createElement("p");
        message.className = "empty-message";
        message.textContent = "Nenhum arquivo carregado";

        appMain.replaceChildren(message);
    };

    const showLoadError = (filePath, reason) => {
        if (!appMain) {
            return;
        }

        sectionListContainer?.replaceChildren();
        appMain.replaceChildren();

        const message = document.createElement("p");
        message.className = "empty-message";
        message.textContent = `Não foi possível abrir a pasta. ${filePath}: ${reason}.`;

        appMain.append(message);
    };

    const createStateGroup = (stateValue) => {
        const stateGroup = document.createElement("span");
        stateGroup.className = "sidebar-player-section-state-group";

        const stateDot = document.createElement("span");
        stateDot.className = `sidebar-player-section-state-dot sidebar-player-section-state-dot-${stateValue}`;
        stateDot.setAttribute("aria-hidden", "true");

        const state = document.createElement("span");
        state.className = "sidebar-player-section-state";
        state.textContent = stateValue;

        stateGroup.append(stateDot, state);

        return stateGroup;
    };

    const renderSectionList = (sections) => {
        if (!sectionListContainer) {
            return;
        }

        const list = document.createElement("ul");
        list.className = "sidebar-section-list";

        sections.forEach((section, index) => {
            const isExpanded = index === 0 || selectedLectureKey?.startsWith(`${section.name}/`);
            const item = document.createElement("li");
            item.className = "sidebar-player-section";
            item.id = `section-${section.name}`;

            const toggle = document.createElement("button");
            toggle.className = "sidebar-player-section-toggle";
            toggle.type = "button";
            toggle.title = section.title;
            toggle.setAttribute("aria-expanded", String(isExpanded));

            const summary = document.createElement("span");
            summary.className = "sidebar-player-section-summary";

            const order = document.createElement("span");
            order.className = "sidebar-player-section-order";
            order.textContent = section.name;

            const details = document.createElement("span");
            details.className = "sidebar-player-section-details";

            const title = document.createElement("span");
            title.className = "sidebar-player-section-title";
            title.textContent = section.title;

            details.append(title, createStateGroup(section.state));
            summary.append(order, details);

            const icon = document.createElement("i");
            icon.className = isExpanded ? "ri-arrow-up-s-line" : "ri-arrow-down-s-line";
            icon.setAttribute("aria-hidden", "true");

            toggle.append(summary, icon);

            const expanded = document.createElement("div");
            expanded.className = "sidebar-player-section-expanded";
            expanded.hidden = !isExpanded;

            const lectureList = document.createElement("ul");
            lectureList.className = "sidebar-player-lecture-list";

            section.lectures.forEach((lecture) => {
                const lectureKey = `${section.name}/${lecture.name}`;
                const lectureItem = document.createElement("li");
                lectureItem.title = lecture.title;

                const lectureButton = document.createElement("button");
                lectureButton.className = "sidebar-player-lecture-container";
                lectureButton.type = "button";
                lectureButton.dataset.lectureKey = lectureKey;

                if (lectureKey === selectedLectureKey) {
                    lectureButton.classList.add("sidebar-player-lecture-container-active");
                }

                const lectureHeader = document.createElement("span");
                lectureHeader.className = "sidebar-player-lecture-header";

                const lectureOrder = document.createElement("span");
                lectureOrder.className = "sidebar-player-lecture-order";
                lectureOrder.textContent = lecture.name;

                const lectureDetails = document.createElement("span");
                lectureDetails.className = "sidebar-player-lecture-details";

                const lectureTitle = document.createElement("span");
                lectureTitle.className = "sidebar-player-lecture-title";
                lectureTitle.textContent = lecture.title;

                lectureHeader.append(lectureOrder, lectureTitle);
                lectureDetails.append(lectureHeader, createStateGroup(lecture.state));
                lectureButton.append(lectureDetails);
                lectureItem.append(lectureButton);
                lectureList.append(lectureItem);
            });

            expanded.append(lectureList);
            item.append(toggle, expanded);
            list.append(item);
        });

        sectionListContainer.replaceChildren(list);
    };

    const createEditableFrontmatterColumn = (title, frontmatter, saveHandler) => {
        const column = document.createElement("section");
        column.className = "workspace-column";

        const heading = document.createElement("h2");
        heading.className = "workspace-column-title";
        heading.textContent = title;

        const fieldList = document.createElement("div");
        fieldList.className = "frontmatter-fields";
        const fields = new Map();

        Object.entries(frontmatter).forEach(([key, value]) => {
            const isNumericField = NUMERIC_FRONTMATTER_FIELDS.includes(key);
            const isContentTypeField = key === "type";
            const isStateField = key === "state";
            const isContentLevelField = key === "level";
            const isDefaultLanguageField = key === "default_language";
            const isTitleField = key === "title";
            const isTextInputField = key in TEXT_FRONTMATTER_MAX_LENGTHS;
            const isSummaryField = key === "summary";
            const label = document.createElement("label");
            label.className = "frontmatter-field";

            const labelText = document.createElement("span");
            labelText.textContent = key;

            const input = isContentTypeField || isStateField || isContentLevelField || isDefaultLanguageField
                ? document.createElement("select")
                : isNumericField
                    ? document.createElement("input")
                    : isTextInputField
                        ? document.createElement("input")
                        : document.createElement("textarea");
            input.name = key;
            input.className = isNumericField || isTextInputField ? "frontmatter-input h-11 w-full" : "";

            if (isContentTypeField) {
                CONTENT_TYPE_OPTIONS.forEach((contentType) => {
                    const option = document.createElement("option");
                    option.value = contentType;
                    option.textContent = contentType;
                    input.append(option);
                });
            }

            if (isStateField) {
                STATE_OPTIONS.forEach((state) => {
                    const option = document.createElement("option");
                    option.value = state;
                    option.textContent = state;
                    input.append(option);
                });
            }

            if (isContentLevelField) {
                CONTENT_LEVEL_OPTIONS.forEach((level) => {
                    const option = document.createElement("option");
                    option.value = level;
                    option.textContent = level;
                    input.append(option);
                });
            }

            if (isDefaultLanguageField) {
                DEFAULT_LANGUAGE_OPTIONS.forEach((language) => {
                    const option = document.createElement("option");
                    option.value = language;
                    option.textContent = language;
                    input.append(option);
                });
            }

            input.value = value;

            if (isNumericField) {
                input.type = "number";
            } else if (isTextInputField) {
                input.type = "text";
                input.maxLength = TEXT_FRONTMATTER_MAX_LENGTHS[key];
            } else if (!isContentTypeField && !isStateField && !isContentLevelField && !isDefaultLanguageField) {
                input.rows = isSummaryField ? 2 : value.length > 80 ? 4 : 2;

                if (isSummaryField) {
                    input.maxLength = SUMMARY_MAX_LENGTH;
                }
            }

            fields.set(key, input);

            if (isNumericField || isTextInputField) {
                const inputWrapper = document.createElement("div");
                inputWrapper.className = "relative w-full frontmatter-input-wrapper";
                inputWrapper.append(input);

                if (isTextInputField) {
                    const count = document.createElement("div");
                    count.className = "frontmatter-character-count";

                    const updateCount = () => {
                        count.textContent = `${input.value.length}/${TEXT_FRONTMATTER_MAX_LENGTHS[key]} caracteres`;
                    };

                    input.addEventListener("input", updateCount);
                    updateCount();
                    label.append(labelText, inputWrapper, count);
                } else {
                    label.append(labelText, inputWrapper);
                }
            } else if (isSummaryField) {
                const count = document.createElement("div");
                count.className = "frontmatter-character-count";

                const updateCount = () => {
                    count.textContent = `${input.value.length}/${SUMMARY_MAX_LENGTH} caracteres`;
                };

                input.addEventListener("input", updateCount);
                updateCount();
                label.append(labelText, input, count);
            } else {
                label.append(labelText, input);
            }

            fieldList.append(label);
        });

        const actions = document.createElement("div");
        actions.className = "workspace-column-actions";

        const status = document.createElement("span");
        status.className = "workspace-save-status";
        status.setAttribute("aria-live", "polite");

        const saveButton = document.createElement("button");
        saveButton.className = "workspace-save-button";
        saveButton.type = "button";
        saveButton.textContent = "Salvar";
        saveButton.addEventListener("click", async () => {
            saveButton.disabled = true;
            status.textContent = "Salvando...";

            try {
                const nextFrontmatter = Object.fromEntries(
                    [...fields.entries()].map(([key, input]) => [key, input.value.trim()]),
                );

                await saveHandler(nextFrontmatter);
                status.textContent = "Salvo";
            } catch (error) {
                console.error(error);
                status.textContent = "Erro ao salvar";
            } finally {
                saveButton.disabled = false;
            }
        });

        actions.append(saveButton, status);
        column.append(heading, fieldList, actions);

        return column;
    };

    const requestWritePermission = async (fileHandle) => {
        const options = { mode: "readwrite" };

        if ((await fileHandle.queryPermission(options)) === "granted") {
            return true;
        }

        return (await fileHandle.requestPermission(options)) === "granted";
    };

    const saveFrontmatter = async (item, nextFrontmatter) => {
        if (!(await requestWritePermission(item.fileHandle))) {
            throw new Error("Permissão de escrita negada");
        }

        const nextContent = stringifyFrontmatter(nextFrontmatter, getMarkdownBody(item.content));
        const writable = await item.fileHandle.createWritable();

        await writable.write(nextContent);
        await writable.close();

        item.content = nextContent;
        item.frontmatter = nextFrontmatter;
        item.title = nextFrontmatter.title ?? item.title;
        item.state = nextFrontmatter.state ?? item.state;
        renderSectionList(currentSections);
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

    const inlineContentFromCell = (cell) => [...cell.childNodes].map(serializeInlineMarkdown).join("").trim();
    const formatTableRow = (cells) => `| ${cells.join(" | ")} |`;
    const serializeEditorMarkdown = (editor) => [...editor.childNodes]
        .map((node) => serializeMarkdownNode(node))
        .join("")
        .replace(/\n{3,}/g, "\n\n")
        .trim();

    const insertHtmlAtCursor = (html) => {
        document.execCommand("insertHTML", false, html);
    };

    const createMarkdownToolbar = (editor) => {
        const toolbar = document.createElement("div");
        toolbar.className = "markdown-toolbar";
        toolbar.setAttribute("role", "toolbar");
        toolbar.setAttribute("aria-label", "Ferramentas de edição Markdown");

        const addButton = (label, title, command, value = null, icon = label) => {
            const button = document.createElement("button");
            button.className = "markdown-toolbar-button";
            button.type = "button";
            button.title = title;
            button.setAttribute("aria-label", title);
            button.innerHTML = icon;
            button.addEventListener("mousedown", (event) => event.preventDefault());
            button.addEventListener("click", () => {
                editor.focus();
                if (command) {
                    document.execCommand(command, false, value);
                }
                editor.dispatchEvent(new Event("input", { bubbles: true }));
            });
            toolbar.append(button);
        };

        addButton("B", "Negrito", "bold", null, "<strong>B</strong>");
        addButton("I", "Itálico", "italic", null, "<em>I</em>");
        addButton("U", "Sublinhado", "underline", null, "<u>U</u>");
        addButton("P", "Parágrafo", "formatBlock", "<p>", "P");
        [1, 2, 3].forEach((level) => addButton(`H${level}`, `Cabeçalho ${level}`, "formatBlock", `<h${level}>`, `H${level}`));
        addButton("link", "Inserir link", "createLink", null, "<i class=\"ri-link\" aria-hidden=\"true\"></i>");
        addButton("image", "Inserir imagem", "insertImage", null, "<i class=\"ri-image-line\" aria-hidden=\"true\"></i>");
        addButton("table", "Inserir tabela", "insertHTML", null, "<i class=\"ri-table-line\" aria-hidden=\"true\"></i>");
        addButton("ul", "Lista com marcadores", "insertUnorderedList", null, "<i class=\"ri-list-unordered\" aria-hidden=\"true\"></i>");
        addButton("ol", "Lista numerada", "insertOrderedList", null, "<i class=\"ri-list-ordered\" aria-hidden=\"true\"></i>");

        toolbar.querySelector('[aria-label="Inserir link"]').addEventListener("click", () => {
            const url = window.prompt("URL do link:");
            if (url) {
                editor.focus();
                document.execCommand("createLink", false, url);
            }
        });
        toolbar.querySelector('[aria-label="Inserir imagem"]').addEventListener("click", () => {
            const url = window.prompt("URL da imagem:");
            if (url) insertHtmlAtCursor(`<img src="${url.replace(/"/g, "&quot;")}" alt="imagem">`);
        });
        toolbar.querySelector('[aria-label="Inserir tabela"]').addEventListener("click", () => {
            insertHtmlAtCursor("<table><thead><tr><th>Coluna 1</th><th>Coluna 2</th></tr></thead><tbody><tr><td>Valor</td><td>Valor</td></tr></tbody></table><p><br></p>");
        });

        return toolbar;
    };

    const renderMarkdown = (editor, markdown) => {
        editor.innerHTML = window.marked
            ? marked.parse(markdown, { gfm: true, breaks: true })
            : markdown.replace(/</g, "&lt;").replace(/>/g, "&gt;");
    };

    const renderLectureWorkspace = (section, lecture) => {
        if (!appMain) {
            return;
        }

        selectedLectureKey = `${section.name}/${lecture.name}`;
        saveLastLecture(selectedLectureKey);

        const workspace = document.createElement("div");
        workspace.className = "lecture-workspace";

        const sectionColumn = createEditableFrontmatterColumn("Sessão", section.frontmatter, (nextFrontmatter) =>
            saveFrontmatter(section, nextFrontmatter),
        );
        const lectureColumn = createEditableFrontmatterColumn("Aula", lecture.frontmatter, (nextFrontmatter) =>
            saveFrontmatter(lecture, nextFrontmatter),
        );

        const markdownColumn = document.createElement("section");
        markdownColumn.className = "workspace-column markdown-column";

        const markdownTitle = document.createElement("h2");
        markdownTitle.className = "workspace-column-title";
        markdownTitle.textContent = "Markdown";

        const markdownEditor = document.createElement("div");
        markdownEditor.className = "markdown-content markdown-body";
        markdownEditor.contentEditable = "true";
        markdownEditor.setAttribute("role", "textbox");
        markdownEditor.setAttribute("aria-multiline", "true");
        markdownEditor.setAttribute("aria-label", "Conteúdo Markdown");
        renderMarkdown(markdownEditor, getMarkdownBody(lecture.content));

        const markdownToolbar = createMarkdownToolbar(markdownEditor);
        const markdownActions = document.createElement("div");
        markdownActions.className = "workspace-column-actions";
        const markdownStatus = document.createElement("span");
        markdownStatus.className = "workspace-save-status";
        markdownStatus.setAttribute("aria-live", "polite");
        const markdownSaveButton = document.createElement("button");
        markdownSaveButton.className = "workspace-save-button";
        markdownSaveButton.type = "button";
        markdownSaveButton.textContent = "Salvar";
        markdownSaveButton.addEventListener("click", async () => {
            markdownSaveButton.disabled = true;
            markdownStatus.textContent = "Salvando...";
            try {
                const nextContent = stringifyFrontmatter(lecture.frontmatter, serializeEditorMarkdown(markdownEditor));
                if (!(await requestWritePermission(lecture.fileHandle))) throw new Error("Permissão de escrita negada");
                const writable = await lecture.fileHandle.createWritable();
                await writable.write(nextContent);
                await writable.close();
                lecture.content = nextContent;
                markdownStatus.textContent = "Salvo";
            } catch (error) {
                console.error(error);
                markdownStatus.textContent = "Erro ao salvar";
            } finally {
                markdownSaveButton.disabled = false;
            }
        });
        markdownActions.append(markdownSaveButton, markdownStatus);
        markdownColumn.append(markdownTitle, markdownToolbar, markdownEditor, markdownActions);
        workspace.append(sectionColumn, lectureColumn, markdownColumn);
        appMain.replaceChildren(workspace);
        renderSectionList(currentSections);
    };

    const readIndexContent = async (directoryHandle, filePath) => {
        try {
            const indexHandle = await directoryHandle.getFileHandle("index.md");
            const indexFile = await indexHandle.getFile();

            return {
                content: await indexFile.text(),
                fileHandle: indexHandle,
                error: null,
            };
        } catch (error) {
            if (error.name === "NotFoundError") {
                return {
                    content: null,
                    error: {
                        filePath,
                        reason: "arquivo index.md não encontrado",
                    },
                };
            }

            throw error;
        }
    };

    const getNumberedDirectories = async (directoryHandle, parentPath = "") => {
        const directories = [];

        for await (const [name, handle] of directoryHandle.entries()) {
            if (handle.kind !== "directory") {
                continue;
            }

            if (!/^\d{2}$/.test(name)) {
                return {
                    directories: [],
                    error: {
                        filePath: `${parentPath}${name}/index.md`,
                        reason: "a pasta deve seguir o padrão numérico 01, 02, 03",
                    },
                };
            }

            directories.push({ name, handle });
        }

        directories.sort((firstDirectory, secondDirectory) => firstDirectory.name.localeCompare(secondDirectory.name));

        const invalidSequenceDirectory = directories.find((directory, index) => {
            const expectedName = String(index + 1).padStart(2, "0");
            return directory.name !== expectedName;
        });

        if (invalidSequenceDirectory) {
            return {
                directories: [],
                error: {
                    filePath: `${parentPath}${invalidSequenceDirectory.name}/index.md`,
                    reason: "as pastas devem formar uma sequência começando em 01",
                },
            };
        }

        return { directories, error: null };
    };

    const getSectionDirectories = async (directoryHandle) => {
        const { directories, error } = await getNumberedDirectories(directoryHandle);

        return { sections: directories, error };
    };

    const validateLectures = async (section) => {
        const { directories, error } = await getNumberedDirectories(section.handle, `${section.name}/`);
        const lectures = [];

        if (error) {
            return { lectures: [], error };
        }

        for (const lecture of directories) {
            const filePath = `${section.name}/${lecture.name}/index.md`;
            const { content, fileHandle, error: indexError } = await readIndexContent(lecture.handle, filePath);

            if (indexError) {
                return { lectures: [], error: indexError };
            }

            const { frontmatter, error: frontmatterError } = validateLectureIndexFrontmatter(content);

            if (frontmatterError) {
                return {
                    lectures: [],
                    error: {
                        filePath,
                        reason: frontmatterError,
                    },
                };
            }

            lectures.push({
                name: lecture.name,
                title: frontmatter.title,
                state: frontmatter.state,
                content,
                frontmatter,
                handle: lecture.handle,
                fileHandle,
            });
        }

        return { lectures, error: null };
    };

    const validateSections = async (sections) => {
        const validSections = [];

        for (const section of sections) {
            const filePath = `${section.name}/index.md`;
            const { content, fileHandle, error } = await readIndexContent(section.handle, filePath);

            if (error) {
                return { sections: [], error };
            }

            const { frontmatter, error: frontmatterError } = validateSectionIndexFrontmatter(content);

            if (frontmatterError) {
                return {
                    sections: [],
                    error: {
                        filePath,
                        reason: frontmatterError,
                    },
                };
            }

            const { lectures, error: lectureError } = await validateLectures(section);

            if (lectureError) {
                return { sections: [], error: lectureError };
            }

            validSections.push({
                name: section.name,
                title: frontmatter.title,
                state: frontmatter.state,
                content,
                frontmatter,
                handle: section.handle,
                fileHandle,
                lectures,
            });
        }

        return { sections: validSections, error: null };
    };

    const toggleSidebarSection = (event) => {
        const toggle = event.target.closest(".sidebar-player-section-toggle");

        if (!toggle) {
            return;
        }

        const section = toggle.closest(".sidebar-player-section");
        const expanded = section?.querySelector(".sidebar-player-section-expanded");
        const icon = toggle.querySelector("i");
        const isExpanded = toggle.getAttribute("aria-expanded") === "true";

        toggle.setAttribute("aria-expanded", String(!isExpanded));

        if (expanded) {
            expanded.hidden = isExpanded;
        }

        if (icon) {
            icon.className = isExpanded ? "ri-arrow-down-s-line" : "ri-arrow-up-s-line";
        }
    };

    const selectLecture = (event) => {
        const lectureButton = event.target.closest("[data-lecture-key]");

        if (!lectureButton) {
            return;
        }

        const [sectionName, lectureName] = lectureButton.dataset.lectureKey.split("/");
        const section = currentSections.find((currentSection) => currentSection.name === sectionName);
        const lecture = section?.lectures.find((currentLecture) => currentLecture.name === lectureName);

        if (!section || !lecture) {
            return;
        }

        renderLectureWorkspace(section, lecture);
    };

    const restoreSelectedLecture = () => {
        const lastLectureKey = getLastLecture();

        if (!lastLectureKey) {
            return false;
        }

        const [sectionName, lectureName] = lastLectureKey.split("/");
        const section = currentSections.find((currentSection) => currentSection.name === sectionName);
        const lecture = section?.lectures.find((currentLecture) => currentLecture.name === lectureName);

        if (!section || !lecture) {
            clearLastLecture();
            return false;
        }

        renderLectureWorkspace(section, lecture);
        return true;
    };

    const loadDirectory = async (directoryHandle, { restoreLecture = false } = {}) => {
        const rootIndex = await readIndexContent(directoryHandle, "index.md");

        if (rootIndex.error) {
            showLoadError(rootIndex.error.filePath, rootIndex.error.reason);
            return false;
        }

        const rootFrontmatterError = validateRootIndexFrontmatter(rootIndex.content);

        if (rootFrontmatterError) {
            showLoadError("index.md", rootFrontmatterError);
            return false;
        }

        const { sections, error: sectionsError } = await getSectionDirectories(directoryHandle);

        if (sectionsError) {
            showLoadError(sectionsError.filePath, sectionsError.reason);
            return false;
        }

        const { sections: validSections, error: sectionError } = await validateSections(sections);

        if (sectionError) {
            showLoadError(sectionError.filePath, sectionError.reason);
            return false;
        }

        currentSections = validSections;
        selectedLectureKey = null;
        renderSectionList(currentSections);

        if (restoreLecture && restoreSelectedLecture()) {
            return true;
        }

        resetMainMessage();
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
        const lectureMatch = currentSections
            .map((section) => ({ section, lecture: section.lectures.find((currentLecture) => currentLecture.name === fileName) }))
            .find((match) => match.lecture);

        if (!lectureMatch) {
            window.alert(`File not file + ${filePath}`);
            return;
        }

        renderLectureWorkspace(lectureMatch.section, lectureMatch.lecture);
    };

    const openFolder = async () => {
        if (!window.showDirectoryPicker) {
            return;
        }

        try {
            const directoryHandle = await window.showDirectoryPicker();
            const isSameFolder = directoryHandle.name === localStorage.getItem(FOLDER_STORAGE_KEY);

            if (!isSameFolder) {
                clearLastLecture();
            }

            const loaded = await loadDirectory(directoryHandle, { restoreLecture: isSameFolder });

            if (loaded) {
                await saveLastFolder(directoryHandle);
            }
        } catch (error) {
            if (error.name !== "AbortError") {
                console.error(error);
            }
        }
    };

    const restoreLastFolder = async () => {
        if (!window.showDirectoryPicker) {
            return;
        }

        try {
            const directoryHandle = await getLastFolderHandle();

            if (!directoryHandle) {
                return;
            }

            const permission = await directoryHandle.queryPermission({ mode: "read" });

            if (permission !== "granted") {
                return;
            }

            await loadDirectory(directoryHandle, { restoreLecture: true });
        } catch (error) {
            console.error(error);
        }
    };

    const initializeFolderPicker = () => {
        if (!openFolderButton) {
            return;
        }

        openFolderButton.addEventListener("click", openFolder);
        sectionListContainer?.addEventListener("click", toggleSidebarSection);
        sectionListContainer?.addEventListener("click", selectLecture);
    };

    initializeTheme();
    initializeFolderPicker();
    restoreLastFolder().then(selectQueryFile);
})();
