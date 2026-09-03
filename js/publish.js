(() => {
    const THEME_STORAGE_KEY = "markeditor-theme";
    const DARK_THEME = "dark";
    const LIGHT_THEME = "light";

    const root = document.documentElement;
    const themeToggle = document.querySelector("[data-theme-toggle]");
    const themeIcon = document.querySelector("[data-theme-icon]");
    const appMain = document.querySelector(".app-main");
    const systemTheme = window.matchMedia("(prefers-color-scheme: dark)");

    const getPreferredTheme = () => {
        const storedTheme = localStorage.getItem(THEME_STORAGE_KEY);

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

    const initializeTheme = () => {
        if (!themeToggle || !themeIcon) {
            return;
        }

        applyTheme(getPreferredTheme());
        themeToggle.addEventListener("click", toggleTheme);
        systemTheme.addEventListener("change", () => {
            if (!localStorage.getItem(THEME_STORAGE_KEY)) {
                applyTheme(systemTheme.matches ? DARK_THEME : LIGHT_THEME);
            }
        });
    };

    const FOLDER_DB_NAME = "markeditor-article";
    const FOLDER_STORE_NAME = "handles";
    const FOLDER_HANDLE_KEY = "last-folder";

    const showError = (message) => {
        window.alert(`Erro: ${message}`);
    };

    const resetMainMessage = (text) => {
        if (!appMain) {
            return;
        }

        const message = document.createElement("p");
        message.className = "empty-message";
        message.textContent = text;
        appMain.replaceChildren(message);
    };

    const getEncodedFilePath = () => {
        const file = new URLSearchParams(window.location.search).get("file");

        if (!file) {
            throw new Error("o parâmetro file não foi informado");
        }

        return file;
    };

    const decodeBase64Path = (encodedPath) => {
        if (!/^(?:[A-Za-z0-9+/]{4})*(?:[A-Za-z0-9+/]{2}==|[A-Za-z0-9+/]{3}=)?$/.test(encodedPath)) {
            throw new Error("o parâmetro file não é um base64 válido");
        }

        try {
            const bytes = Uint8Array.from(window.atob(encodedPath), (character) => character.charCodeAt(0));
            return new TextDecoder("utf-8", { fatal: true }).decode(bytes);
        } catch {
            throw new Error("não foi possível converter file de base64 para texto");
        }
    };

    const getLastFolderHandle = () => new Promise((resolve, reject) => {
        const request = window.indexedDB.open(FOLDER_DB_NAME, 1);

        request.onsuccess = () => {
            const database = request.result;
            const transaction = database.transaction(FOLDER_STORE_NAME, "readonly");
            const handleRequest = transaction.objectStore(FOLDER_STORE_NAME).get(FOLDER_HANDLE_KEY);

            handleRequest.onsuccess = () => {
                database.close();
                resolve(handleRequest.result ?? null);
            };
            handleRequest.onerror = () => {
                database.close();
                reject(handleRequest.error);
            };
        };
        request.onerror = () => reject(request.error);
    });

    const getFileHandle = async (directoryHandle, filePath) => {
        const pathParts = filePath.split("/");

        if (!filePath || pathParts.some((part) => !part || part === "." || part === "..")) {
            throw new Error("o caminho do arquivo é inválido");
        }

        let currentHandle = directoryHandle;

        for (const pathPart of pathParts.slice(0, -1)) {
            currentHandle = await currentHandle.getDirectoryHandle(pathPart);
        }

        return currentHandle.getFileHandle(pathParts.at(-1));
    };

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

            if (key) {
                frontmatter[key] = value;
            }

            return frontmatter;
        }, {});
    };

    const formatFileDate = (timestamp) => timestamp
        ? new Intl.DateTimeFormat("pt-BR", { dateStyle: "short", timeStyle: "short" }).format(new Date(timestamp))
        : "Indisponível";

    const createDefinitionItem = (term, description) => {
        const item = document.createElement("div");
        const itemTerm = document.createElement("dt");
        const itemDescription = document.createElement("dd");

        itemTerm.textContent = term;
        itemDescription.textContent = description || "Indisponível";
        item.append(itemTerm, itemDescription);

        return item;
    };

    const canvas_square_title = {
        box: { x: 173, y: 483, width: 709, height: 144 },
        color: "#FFF",
        fontFamily: "Instrument Sans",
        fontSize: 48,
        fontStyle: "normal",
        fontWeight: 500,
        lineHeight: 48,
        letterSpacing: 0,
    };

    const canvas_square_summary = {
        box: { x: 173, y: 675, width: 709, height: 152 },
        color: "#C4C4C4",
        fontFamily: "Instrument Sans",
        fontSize: 32,
        fontStyle: "normal",
        fontWeight: 200,
        lineHeight: 38.4,
        letterSpacing: 0,
        prefix: "",
    };

    const canvas_post_title = {
        box: { x: 187, y: 675, width: 709, height: 144 },
        color: "#FFF",
        fontFamily: "Instrument Sans",
        fontSize: 48,
        fontStyle: "normal",
        fontWeight: 500,
        lineHeight: 48,
        letterSpacing: 0,
    };

    const canvas_post_summary = {
        box: { x: 189, y: 879, width: 709, height: 152 },
        color: "#C4C4C4",
        fontFamily: "Instrument Sans",
        fontSize: 32,
        fontStyle: "normal",
        fontWeight: 400,
        lineHeight: 38.4,
        letterSpacing: 0,
        prefix: "",
    };

    const canvas_story_title = {
        box: { x: 168, y: 932, width: 709, height: 144 },
        color: "#FFF",
        fontFamily: "Instrument Sans",
        fontSize: 48,
        fontStyle: "normal",
        fontWeight: 500,
        lineHeight: 48,
        letterSpacing: 0,
    };

    const canvas_story_summary = {
        box: { x: 168, y: 1131, width: 709, height: 152 },
        color: "#C4C4C4",
        fontFamily: "Instrument Sans",
        fontSize: 32,
        fontStyle: "normal",
        fontWeight: 400,
        lineHeight: 38.4,
        letterSpacing: 0,
        prefix: "",
    };

    const drawTitleOnCanvas = (canvas, title, box, typography = {}) => {
        const context = canvas.getContext("2d");
        const fontSize = typography.fontSize ?? 64;
        const lineHeight = typography.lineHeight ?? 57.6;
        const letterSpacing = typography.letterSpacing ?? -3.2;
        const fontFamily = typography.fontFamily ?? "DM Mono";
        const fontStyle = typography.fontStyle ?? "normal";
        const fontWeight = typography.fontWeight ?? 500;
        const color = typography.color ?? "#ffffff";

        context.save();
        context.beginPath();
        context.rect(box.x, box.y, box.width, box.height);
        context.clip();
        context.font = `${fontStyle} ${fontWeight} ${fontSize}px "${fontFamily}"`;
        context.fillStyle = color;
        context.textBaseline = "top";

        if ("letterSpacing" in context) {
            context.letterSpacing = `${letterSpacing}px`;
        }

        const prefix = typography.prefix ?? "> ";
        const words = (`${prefix}${String(title || "")}`).split(/\s+/).filter(Boolean);
        const lines = [];
        let currentLine = "";
        const measure = (text) => context.measureText(text).width;

        words.forEach((word) => {
            const candidate = currentLine ? `${currentLine} ${word}` : word;

            if (currentLine && measure(candidate) > box.width) {
                lines.push(currentLine);
                currentLine = word;
            } else {
                currentLine = candidate;
            }
        });

        if (currentLine) {
            lines.push(currentLine);
        }

        lines.forEach((line, lineIndex) => {
            const y = box.y + lineIndex * lineHeight;

            if (y + lineHeight <= box.y + box.height) {
                context.fillText(line, box.x, y);
            }
        });

        context.restore();
    };

    const downloadCanvasAsPng = (canvas, fileName) => new Promise((resolve, reject) => {
        canvas.toBlob((blob) => {
            if (!blob) {
                reject(new Error("não foi possível exportar o canvas"));
                return;
            }

            const link = document.createElement("a");
            link.download = fileName;
            link.href = URL.createObjectURL(blob);
            link.click();
            URL.revokeObjectURL(link.href);
            resolve();
        }, "image/png");
    });

    const renderPublishWorkspace = (article) => {
        if (!appMain) {
            return;
        }

        const workspace = document.createElement("div");
        workspace.className = "publish-workspace";

        const metadataColumn = document.createElement("aside");
        metadataColumn.className = "workspace-column publish-metadata-column";
        metadataColumn.setAttribute("aria-label", "Informações do arquivo");

        const metadataContent = document.createElement("div");
        metadataContent.className = "publish-metadata-content";

        const fileSection = document.createElement("section");
        fileSection.className = "publish-panel-section";
        const fileTitle = document.createElement("h2");
        fileTitle.className = "workspace-column-title";
        fileTitle.textContent = "Arquivo";
        const fileMetadata = document.createElement("dl");
        fileMetadata.className = "article-file-metadata publish-metadata-list";
        fileMetadata.append(
            createDefinitionItem("Nome", article.name),
            createDefinitionItem("Criado em", "Indisponível"),
            createDefinitionItem("Última edição", formatFileDate(article.lastModified)),
        );
        fileSection.append(fileTitle, fileMetadata);

        const frontmatterSection = document.createElement("section");
        frontmatterSection.className = "publish-panel-section";
        const frontmatterTitle = document.createElement("h2");
        frontmatterTitle.className = "workspace-column-title";
        frontmatterTitle.textContent = "Frontmatter";
        const frontmatterMetadata = document.createElement("dl");
        frontmatterMetadata.className = "article-file-metadata publish-metadata-list";

        const frontmatterEntries = Object.entries(article.frontmatter);

        if (frontmatterEntries.length) {
            frontmatterMetadata.append(...frontmatterEntries.map(([key, value]) => createDefinitionItem(key, value)));
        } else {
            frontmatterMetadata.append(createDefinitionItem("Status", "Sem frontmatter"));
        }

        frontmatterSection.append(frontmatterTitle, frontmatterMetadata);
        metadataContent.append(fileSection, frontmatterSection);

        const footer = document.createElement("footer");
        footer.className = "publish-metadata-footer";
        const editButton = document.createElement("button");
        editButton.className = "workspace-save-button publish-edit-button";
        editButton.type = "button";
        editButton.textContent = "EDIT";
        editButton.addEventListener("click", () => {
            window.location.href = `article.html?file=${encodeURIComponent(article.encodedFilePath)}`;
        });
        footer.append(editButton);
        metadataColumn.append(metadataContent, footer);

        const previewColumn = document.createElement("section");
        previewColumn.className = "publish-preview-column";
        previewColumn.setAttribute("aria-label", "Exportação de imagens");

        const canvasGrid = document.createElement("div");
        canvasGrid.className = "publish-canvas-grid";
        const canvases = [];

        const canvasImages = [
            { name: "square", source: "images/square.png" },
            { name: "post", source: "images/post.png" },
            { name: "story", source: "images/story.png" },
        ];

        canvasImages.forEach(({ name, source }) => {
            const canvasItem = document.createElement("div");
            canvasItem.className = "publish-canvas-item";

            const canvas = document.createElement("canvas");
            canvas.className = "publish-canvas";
            canvas.setAttribute("aria-label", `Canvas ${name}`);
            canvases.push({ canvas, name });

            const image = new Image();
            image.onload = async () => {
                canvas.width = image.naturalWidth;
                canvas.height = image.naturalHeight;
                canvas.getContext("2d").drawImage(image, 0, 0);

                try {
                    const fonts = name === "square"
                        ? [canvas_square_title, canvas_square_summary]
                        : name === "post" ? [canvas_post_title, canvas_post_summary]
                            : name === "story" ? [canvas_story_title, canvas_story_summary] : [];
                    await Promise.all(fonts.map((font) => document.fonts.load(
                        `${font.fontWeight} ${font.fontSize}px "${font.fontFamily}"`,
                    )));
                } catch { }

                if (name === "square") {
                    drawTitleOnCanvas(canvas, article.frontmatter.title, canvas_square_title.box, canvas_square_title);
                    drawTitleOnCanvas(canvas, article.frontmatter.summary, canvas_square_summary.box, canvas_square_summary);
                }

                if (name === "post") {
                    drawTitleOnCanvas(canvas, article.frontmatter.title, canvas_post_title.box, canvas_post_title);
                    drawTitleOnCanvas(canvas, article.frontmatter.summary, canvas_post_summary.box, canvas_post_summary);
                }

                if (name === "story") {
                    drawTitleOnCanvas(canvas, article.frontmatter.title, canvas_story_title.box, canvas_story_title);
                    drawTitleOnCanvas(canvas, article.frontmatter.summary, canvas_story_summary.box, canvas_story_summary);
                }
            };
            image.src = source;

            canvasItem.append(canvas);
            canvasGrid.append(canvasItem);
        });

        const previewFooter = document.createElement("footer");
        previewFooter.className = "publish-preview-footer";
        const exportAllButton = document.createElement("button");
        exportAllButton.className = "workspace-save-button publish-export-all-button";
        exportAllButton.type = "button";
        exportAllButton.textContent = "EXPORT ALL";
        exportAllButton.addEventListener("click", async () => {
            const fileName = article.name.replace(/\.[^/.]+$/, "");

            exportAllButton.disabled = true;

            try {
                await Promise.all(canvases.map(({ canvas, name }) => downloadCanvasAsPng(
                    canvas,
                    `${fileName}_${name}.png`,
                )));
            } catch (error) {
                console.error(error);
                showError("não foi possível exportar as imagens");
            } finally {
                exportAllButton.disabled = false;
            }
        });
        previewFooter.append(exportAllButton);
        previewColumn.append(canvasGrid, previewFooter);

        workspace.append(metadataColumn, previewColumn);
        appMain.replaceChildren(workspace);
    };

    const initialize = async () => {
        try {
            const encodedFilePath = getEncodedFilePath();
            const filePath = decodeBase64Path(encodedFilePath);
            const directoryHandle = await getLastFolderHandle();

            if (!directoryHandle) {
                throw new Error("a pasta de origem não está disponível");
            }

            const fileHandle = await getFileHandle(directoryHandle, filePath);
            const file = await fileHandle.getFile();
            const content = await file.text();

            renderPublishWorkspace({
                name: file.name,
                path: filePath,
                encodedFilePath,
                frontmatter: parseFrontmatter(content),
                lastModified: file.lastModified,
            });
        } catch (error) {
            console.error(error);
            resetMainMessage("Não foi possível carregar o arquivo.");
            showError(error.message || "não foi possível verificar o arquivo");
        }
    };

    initializeTheme();
    initialize();
})();