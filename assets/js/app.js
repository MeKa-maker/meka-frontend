/* =========================================================
   MEKA RTG & STS
   FRONTEND V1.3
   Cloudflare Pages + Worker + D1
   ========================================================= */

"use strict";

/* =========================================================
   CONFIGURATION
   ========================================================= */

const API_BASE =
    "https://meka-rtg-sts.kauljeancharles.workers.dev";

const contentArea =
    document.getElementById("contentArea");

const breadcrumb =
    document.getElementById("breadcrumb");

/* =========================================================
   UTILITAIRES
   ========================================================= */

function escapeHTML(value) {

    return String(value ?? "").replace(
        /[&<>"']/g,
        char => ({
            "&": "&amp;",
            "<": "&lt;",
            ">": "&gt;",
            '"': "&quot;",
            "'": "&#39;"
        })[char]
    );

}

function positiveId(value) {

    const id = Number(value);

    return Number.isSafeInteger(id) && id > 0
        ? id
        : null;

}

async function apiGet(path, optional = false) {

    try {

        const response = await fetch(
            API_BASE + path,
            {
                headers: {
                    Accept: "application/json"
                }
            }
        );

        if (!response.ok) {

            throw new Error(
                `Erreur API ${path} : ${response.status}`
            );

        }

        const data = await response.json();

        if (!Array.isArray(data)) {

            throw new Error(
                "Réponse API inattendue"
            );

        }

        return data;

    } catch (error) {

        if (optional) {

            console.warn(
                "Module indisponible :",
                path,
                error
            );

            return null;

        }

        throw error;

    }

}

function showLoading() {

    contentArea.innerHTML = `
        <section class="panel">
            <p>Chargement des données MEKA...</p>
        </section>
    `;

}

function emptyMessage(
    message = "Aucune donnée enregistrée."
) {

    return `
        <p class="empty">
            ${escapeHTML(message)}
        </p>
    `;

}

function createPanel(title, content) {

    return `
        <section class="panel">
            <h2>${escapeHTML(title)}</h2>
            ${content}
        </section>
    `;

}

function createGroup(
    title,
    content,
    opened = false
) {

    return `
        <details
            class="detail-group"
            ${opened ? "open" : ""}
        >
            <summary>
                ${escapeHTML(title)}
            </summary>

            <div class="group-body">
                ${content || emptyMessage()}
            </div>
        </details>
    `;

}

function createLink(
    href,
    title,
    subtitle = ""
) {

    return `
        <a
            href="${escapeHTML(href)}"
            class="tile"
        >
            <strong>
                ${escapeHTML(title)}
            </strong>

            ${
                subtitle
                    ? `<small>${escapeHTML(subtitle)}</small>`
                    : ""
            }
        </a>
    `;

}

function updateBreadcrumb(items) {

    breadcrumb.innerHTML = items.map(
        ([label, href]) => {

            if (href) {

                return `
                    <a href="${escapeHTML(href)}">
                        ${escapeHTML(label)}
                    </a>
                `;

            }

            return `
                <span>
                    ${escapeHTML(label)}
                </span>
            `;

        }
    ).join(
        '<span aria-hidden="true">›</span>'
    );

}

/* =========================================================
   ACCUEIL
   ========================================================= */

function showHome() {

    updateBreadcrumb([
        ["Accueil"]
    ]);

    contentArea.innerHTML = `

        <section class="hero">

            <h1>MEKA RTG & STS</h1>

            <p class="muted">
                Base de connaissances techniques
            </p>

        </section>

        <section class="home-grid">

            <a
                href="#/category/RTG"
                class="hero-card rtg"
            >
                <strong>RTG</strong>
                <span>Rubber Tyred Gantry</span>
            </a>

            <a
                href="#/category/STS"
                class="hero-card sts"
            >
                <strong>STS</strong>
                <span>Ship To Shore</span>
            </a>

        </section>
    `;

}

/* =========================================================
   CATÉGORIES RTG / STS
   ========================================================= */

async function loadCategory(category) {

    const engines = await apiGet("/engines");

    const filtered = engines.filter(
        engine => engine.category === category
    );

    updateBreadcrumb([
        ["Accueil", "#/"],
        [category]
    ]);

    const cards = filtered.map(
        engine => createLink(
            `#/engine/${engine.id}`,
            engine.name,
            engine.manufacturer || ""
        )
    ).join("");

    contentArea.innerHTML = createPanel(
        `Types d'engins ${category}`,
        filtered.length
            ? `<div class="grid">${cards}</div>`
            : emptyMessage()
    );

}

/* =========================================================
   TYPE D'ENGIN
   ========================================================= */

async function loadEngine(engineId) {

    const [engines, functions] = await Promise.all([
        apiGet("/engines"),
        apiGet("/functions")
    ]);

    const engine = engines.find(
        item => Number(item.id) === engineId
    );

    if (!engine) {
        throw new Error("Type d'engin introuvable");
    }

    const engineFunctions = functions.filter(
        item => Number(item.engine_type_id) === engineId
    );

    const primary = engineFunctions.filter(
        item => item.function_type === "PRIMARY"
    );

    const support = engineFunctions.filter(
        item => item.function_type === "SUPPORT"
    );

    updateBreadcrumb([
        ["Accueil", "#/"],
        [
            engine.category,
            `#/category/${engine.category}`
        ],
        [engine.name]
    ]);

    function renderFunctions(items) {

        if (!items.length) {
            return emptyMessage();
        }

        return `
            <div class="grid">
                ${items.map(item => createLink(
                    `#/function/${item.id}/engine/${engineId}`,
                    item.name
                )).join("")}
            </div>
        `;

    }

    contentArea.innerHTML = `

        <h1>${escapeHTML(engine.name)}</h1>

        ${createPanel(
            "Informations générales",
            `
                <p>
                    ${escapeHTML(
                        engine.description ||
                        "Description non renseignée"
                    )}
                </p>

                <p class="muted">
                    Constructeur :
                    ${escapeHTML(
                        engine.manufacturer ||
                        "Non renseigné"
                    )}
                </p>
            `
        )}

        ${createPanel(
            "Fonctions principales",
            renderFunctions(primary)
        )}

        ${createPanel(
            "Fonctions support",
            renderFunctions(support)
        )}

        ${createPanel(
            "Documents et formations",
            `
                <p class="muted">
                    Les documents et formations
                    sont organisés par type d'engin.
                </p>
            `
        )}
    `;

}

/* =========================================================
   CHEMINS DES FICHIERS
   ========================================================= */

function getFilePath(path) {

    if (
        typeof path !== "string" ||
        !path.trim()
    ) {
        return null;
    }

    // Les fichiers sont servis par Cloudflare Pages.
    // Les URL externes et les chemins parents sont refusés.

    if (
        /^(?:[a-z][a-z0-9+.-]*:|\/\/)/i.test(path)
    ) {
        return null;
    }

    const cleanPath = path.replace(/^\/+/, "");

    const segments = cleanPath.split("/");

    if (
        segments.some(
            segment =>
                segment === ".." ||
                segment === "." ||
                !segment
        )
    ) {
        return null;
    }

    return "/" + segments
        .map(encodeURIComponent)
        .join("/");

}

/* =========================================================
   PHOTOS
   ========================================================= */

function renderPhotos(photos) {

    if (!photos || !photos.length) {
        return "";
    }

    const html = photos.map(photo => {

        const src = getFilePath(
            photo.file_path
        );

        if (!src) {
            return "";
        }

        const title =
            photo.photo_type === "NAMEPLATE"
                ? "Plaque signalétique"
                : photo.title ||
                  "Photo complémentaire";

        return `
            <button
                type="button"
                class="photo-button"
                data-photo="${escapeHTML(src)}"
                data-caption="${escapeHTML(title)}"
            >
                <img
                    src="${escapeHTML(src)}"
                    alt="${escapeHTML(title)}"
                    loading="lazy"
                >

                <span>
                    ${escapeHTML(title)}
                </span>
            </button>
        `;

    }).join("");

    return html
        ? `<div class="photos">${html}</div>`
        : "";

}

/* =========================================================
   DOCUMENTS PDF / EXCEL / POWERPOINT
   ========================================================= */

function getDocumentFormat(fileName) {

    const name = String(fileName || "").toLowerCase();

    if (name.endsWith(".pdf")) {
        return "PDF";
    }

    if (
        name.endsWith(".xls") ||
        name.endsWith(".xlsx")
    ) {
        return "EXCEL";
    }

    if (
        name.endsWith(".ppt") ||
        name.endsWith(".pptx")
    ) {
        return "POWERPOINT";
    }

    return "AUTRE";

}

function renderDocuments(documents) {

    if (!documents || !documents.length) {
        return emptyMessage(
            "Aucun document associé."
        );
    }

    return `
        <div class="list-container">

            ${documents.map(document => {

                const filePath = getFilePath(
                    document.file_path
                );

                const format = getDocumentFormat(
                    document.file_name ||
                    document.file_path
                );

                if (!filePath) {
                    return `
                        <div class="component">
                            <strong>
                                ${escapeHTML(document.title)}
                            </strong>
                            <p class="muted">
                                Fichier indisponible.
                            </p>
                        </div>
                    `;
                }

                return `
                    <div class="component">

                        <h4>
                            ${escapeHTML(document.title)}
                        </h4>

                        <p class="muted">
                            Format : ${format}
                        </p>

                        ${
                            document.description
                                ? `<p>${escapeHTML(
                                    document.description
                                )}</p>`
                                : ""
                        }

                        <a
                            class="tile"
                            href="${escapeHTML(filePath)}"
                            target="_blank"
                            rel="noopener noreferrer"
                        >
                            Ouvrir le document
                        </a>

                        <a
                            class="tile"
                            href="${escapeHTML(filePath)}"
                            download
                        >
                            Télécharger
                        </a>

                    </div>
                `;

            }).join("")}

        </div>
    `;

}

/* =========================================================
   OUTILLAGE
   ========================================================= */

function renderToolPills(tools) {

    if (!tools || !tools.length) {
        return emptyMessage(
            "Aucun outil renseigné."
        );
    }

    return tools.map(tool => {

        const type =
            tool.tool_type === "DISASSEMBLY"
                ? "Démontage"
                : "Réglage";

        return `
            <span class="pill">
                ${escapeHTML(type)} :
                ${escapeHTML(tool.name)}
            </span>
        `;

    }).join("");

}

function renderTools(tools) {

    if (!tools || !tools.length) {
        return "";
    }

    return `
        <div class="tool-list">

            <h4>
                Outillage de démontage et de réglage
            </h4>

            ${renderToolPills(tools)}

        </div>
    `;

}

/* =========================================================
   FICHE COMPOSANT
   ========================================================= */

function renderComponent(
    item,
    componentType,
    photos,
    tools,
    additionalContent = ""
) {

    const componentPhotos = (
        photos || []
    ).filter(
        photo =>
            photo.component_type === componentType &&
            Number(photo.component_id) ===
            Number(item.id)
    );

    const componentTools = (
        tools || []
    ).filter(
        tool =>
            tool.component_type === componentType &&
            Number(tool.component_id) ===
            Number(item.id)
    );

    return `
        <article class="component">

            <h4>
                ${escapeHTML(item.name)}
            </h4>

            ${
                item.description
                    ? `<p>${escapeHTML(
                        item.description
                    )}</p>`
                    : ""
            }

            ${renderPhotos(componentPhotos)}

            ${renderTools(componentTools)}

            ${additionalContent}

        </article>
    `;

}

function renderComponentList(
    items,
    componentType,
    photos,
    tools
) {

    if (!items || !items.length) {
        return emptyMessage();
    }

    return items.map(
        item => renderComponent(
            item,
            componentType,
            photos,
            tools
        )
    ).join("");

}

/* =========================================================
   OUTILLAGE MOTEUR ET COMPARTIMENTS
   ========================================================= */

function renderMotorTooling(
    motor,
    compartments,
    photos,
    tools
) {

    const motorTools = (tools || []).filter(
        tool =>
            tool.component_type === "MOTOR" &&
            Number(tool.component_id) ===
            Number(motor.id)
    );

    const compartmentTools = compartments.flatMap(
        compartment => (tools || []).filter(
            tool =>
                tool.component_type ===
                "MOTOR_COMPARTMENT" &&
                Number(tool.component_id) ===
                Number(compartment.id)
        )
    );

    const uniqueTools = new Map();

    [...motorTools, ...compartmentTools].forEach(
        tool => {

            const key =
                tool.tool_type + "|" +
                String(tool.name)
                    .trim()
                    .toLowerCase();

            if (!uniqueTools.has(key)) {
                uniqueTools.set(key, tool);
            }

        }
    );

    const generalTools = [
        ...uniqueTools.values()
    ];

    const compartmentsHTML = compartments.map(
        compartment => {

            const ownTools = (tools || []).filter(
                tool =>
                    tool.component_type ===
                    "MOTOR_COMPARTMENT" &&
                    Number(tool.component_id) ===
                    Number(compartment.id)
            );

            return createGroup(
                compartment.name,
                `
                    ${renderComponent(
                        compartment,
                        "MOTOR_COMPARTMENT",
                        photos,
                        []
                    )}

                    <h4>
                        Outils de démontage et de réglage
                    </h4>

                    ${renderToolPills(ownTools)}
                `
            );

        }
    ).join("");

    return createGroup(
        "Outillage",

        createGroup(
            "Outillage général du moteur",
            renderToolPills(generalTools),
            true
        )

        +

        createGroup(
            `Compartiments (${compartments.length})`,
            compartmentsHTML || emptyMessage()
        )
    );

}

/* =========================================================
   FONCTION PRINCIPALE
   ========================================================= */

async function loadPrimaryFunction(
    selectedFunction,
    engine
) {

    const functionId = selectedFunction.id;

    const [
        motors,
        functionSensors,
        functionLimits,
        photos,
        tools,
        documents
    ] = await Promise.all([

        apiGet(
            `/motors?function_id=${functionId}`
        ),

        apiGet(
            `/function-sensors?function_id=${functionId}`,
            true
        ),

        apiGet(
            `/function-limit-switches?function_id=${functionId}`,
            true
        ),

        apiGet("/photos", true),

        apiGet("/tools", true),

        apiGet(
            `/documents?function_id=${functionId}`,
            true
        )

    ]);

    const motorDetails = await Promise.all(
        motors.map(async motor => {

            const [
                encoders,
                sensors,
                limits,
                compartments
            ] = await Promise.all([

                apiGet(
                    `/encoders?motor_id=${motor.id}`
                ),

                apiGet(
                    `/motor-sensors?motor_id=${motor.id}`
                ),

                apiGet(
                    `/motor-limit-switches?motor_id=${motor.id}`
                ),

                apiGet(
                    `/motor-compartments?motor_id=${motor.id}`,
                    true
                )

            ]);

            return {
                motor,
                encoders,
                sensors,
                limits,
                compartments: compartments || []
            };

        })
    );

    const motorCards = motorDetails.map(
        detail => {

            const motor = detail.motor;

            const motorPhotos = (photos || []).filter(
                photo =>
                    photo.component_type === "MOTOR" &&
                    Number(photo.component_id) ===
                    Number(motor.id)
            );

            return `
                <article class="component">

                    <h4>
                        ${escapeHTML(motor.name)}
                    </h4>

                    <p>
                        ${escapeHTML(
                            motor.description || ""
                        )}
                    </p>

                    ${renderPhotos(motorPhotos)}

                    ${createGroup(
                        `Codeurs moteur (${detail.encoders.length})`,
                        renderComponentList(
                            detail.encoders,
                            "ENCODER",
                            photos,
                            tools
                        )
                    )}

                    ${createGroup(
                        `Capteurs moteur (${detail.sensors.length})`,
                        renderComponentList(
                            detail.sensors,
                            "MOTOR_SENSOR",
                            photos,
                            tools
                        )
                    )}

                    ${createGroup(
                        `Limit switch moteur (${detail.limits.length})`,
                        renderComponentList(
                            detail.limits,
                            "MOTOR_LIMIT_SWITCH",
                            photos,
                            tools
                        )
                    )}

                    ${renderMotorTooling(
                        motor,
                        detail.compartments,
                        photos,
                        tools
                    )}

                </article>
            `;

        }
    ).join("");

    contentArea.innerHTML = `

        <h1>
            Fonction :
            ${escapeHTML(selectedFunction.name)}
        </h1>

        <p class="muted">
            ${escapeHTML(engine.name)}
        </p>

        ${createGroup(
            `Moteurs (${motors.length})`,
            motorCards || emptyMessage(),
            true
        )}

        ${createGroup(
            "Capteurs",
            functionSensors === null
                ? emptyMessage("API indisponible.")
                : renderComponentList(
                    functionSensors,
                    "FUNCTION_SENSOR",
                    photos,
                    tools
                )
        )}

        ${createGroup(
            "Limit switch",
            functionLimits === null
                ? emptyMessage("API indisponible.")
                : renderComponentList(
                    functionLimits,
                    "FUNCTION_LIMIT_SWITCH",
                    photos,
                    tools
                )
        )}

        ${createGroup(
            "Documents associés",
            documents === null
                ? emptyMessage("API documentaire indisponible.")
                : renderDocuments(documents)
        )}

    `;

}

/* =========================================================
   FONCTION SUPPORT
   ========================================================= */

async function loadSupportFunction(
    selectedFunction,
    engine
) {

    const functionId = selectedFunction.id;

    const [equipments, photos] = await Promise.all([

        apiGet(
            `/support-equipments?function_id=${functionId}`,
            true
        ),

        apiGet("/photos", true)

    ]);

    let equipmentsHTML = "";

    if (equipments === null) {

        equipmentsHTML = emptyMessage(
            "API des équipements support indisponible."
        );

    } else if (!equipments.length) {

        equipmentsHTML = emptyMessage(
            "Aucun équipement ajouté pour cette fonction."
        );

    } else {

        const equipmentCards = await Promise.all(
            equipments.map(async equipment => {

                const documents = await apiGet(
                    `/support-equipment-documents?equipment_id=${equipment.id}`,
                    true
                );

                return renderComponent(
                    equipment,
                    "SUPPORT_EQUIPMENT",
                    photos,
                    [],

                    createGroup(
                        "Documents associés",

                        documents === null
                            ? emptyMessage(
                                "API documentaire indisponible."
                            )
                            : renderDocuments(documents)
                    )
                );

            })
        );

        equipmentsHTML = equipmentCards.join("");

    }

    contentArea.innerHTML = `

        <h1>
            Fonction :
            ${escapeHTML(selectedFunction.name)}
        </h1>

        <p class="muted">
            ${escapeHTML(engine.name)}
        </p>

        ${createGroup(
            `Équipements (${equipments?.length || 0})`,
            equipmentsHTML,
            true
        )}

    `;

}

/* =========================================================
   SÉLECTION D'UNE FONCTION
   ========================================================= */

async function loadFunction(
    functionId,
    engineId
) {

    const [engines, functions] = await Promise.all([
        apiGet("/engines"),
        apiGet("/functions")
    ]);

    const engine = engines.find(
        item => Number(item.id) === engineId
    );

    const selectedFunction = functions.find(
        item => Number(item.id) === functionId
    );

    if (!engine || !selectedFunction) {
        throw new Error("Fonction introuvable");
    }

    if (
        Number(selectedFunction.engine_type_id) !==
        engineId
    ) {
        throw new Error(
            "Cette fonction n'appartient pas à cet engin"
        );
    }

    updateBreadcrumb([
        ["Accueil", "#/"],
        [
            engine.category,
            `#/category/${engine.category}`
        ],
        [
            engine.name,
            `#/engine/${engineId}`
        ],
        [selectedFunction.name]
    ]);

    if (
        selectedFunction.function_type === "SUPPORT"
    ) {

        await loadSupportFunction(
            selectedFunction,
            engine
        );

    } else {

        await loadPrimaryFunction(
            selectedFunction,
            engine
        );

    }

}

/* =========================================================
   RECHERCHE
   ========================================================= */

async function searchMEKA(query) {

    const [engines, functions] = await Promise.all([
        apiGet("/engines"),
        apiGet("/functions")
    ]);

    const keyword =
        query.toLocaleLowerCase("fr");

    const foundEngines = engines.filter(
        engine =>
            [
                engine.name,
                engine.manufacturer,
                engine.description
            ].some(
                value =>
                    String(value || "")
                        .toLocaleLowerCase("fr")
                        .includes(keyword)
            )
    );

    const foundFunctions = functions.filter(
        item =>
            [
                item.name,
                item.engine_name
            ].some(
                value =>
                    String(value || "")
                        .toLocaleLowerCase("fr")
                        .includes(keyword)
            )
    );

    updateBreadcrumb([
        ["Accueil", "#/"],
        ["Recherche"]
    ]);

    const engineResults = foundEngines.map(
        engine => createLink(
            `#/engine/${engine.id}`,
            engine.name,
            "Type d'engin"
        )
    ).join("");

    const functionResults = foundFunctions.map(
        item => {

            const engine = engines.find(
                e =>
                    Number(e.id) ===
                    Number(item.engine_type_id)
            );

            if (!engine) {
                return "";
            }

            return createLink(
                `#/function/${item.id}/engine/${engine.id}`,
                item.name,
                `Fonction de ${engine.name}`
            );

        }
    ).join("");

    contentArea.innerHTML = createPanel(
        `Recherche : ${query}`,
        `
            <div class="grid">
                ${
                    engineResults +
                    functionResults ||
                    emptyMessage("Aucun résultat")
                }
            </div>
        `
    );

}

/* =========================================================
   ROUTEUR
   ========================================================= */

async function renderRoute() {

    showLoading();

    let path = "";

    try {

        path = decodeURIComponent(
            window.location.hash.slice(2) || ""
        );

    } catch {

        path = "";

    }

    const parts = path.split("/");

    try {

        if (!parts[0]) {
            showHome();
            return;
        }

        if (
            parts[0] === "category" &&
            ["RTG", "STS"].includes(parts[1])
        ) {

            await loadCategory(parts[1]);
            return;

        }

        if (
            parts[0] === "engine" &&
            positiveId(parts[1])
        ) {

            await loadEngine(
                positiveId(parts[1])
            );

            return;

        }

        if (
            parts[0] === "function" &&
            positiveId(parts[1]) &&
            parts[2] === "engine" &&
            positiveId(parts[3])
        ) {

            await loadFunction(
                positiveId(parts[1]),
                positiveId(parts[3])
            );

            return;

        }

        if (
            parts[0] === "search" &&
            parts[1]
        ) {

            await searchMEKA(
                parts.slice(1).join("/")
            );

            return;

        }

        const modules = {

            documents: [
                "Documents",
                "Les documents sont organisés par type d'engin."
            ],

            formations: [
                "Formations",
                "Module Formations en cours de développement."
            ],

            apropos: [
                "À propos",
                "MEKA : plateforme de connaissances techniques RTG et STS."
            ]

        };

        if (modules[parts[0]]) {

            const [title, description] =
                modules[parts[0]];

            updateBreadcrumb([
                ["Accueil", "#/"],
                [title]
            ]);

            contentArea.innerHTML =
                createPanel(
                    title,
                    `<p>${escapeHTML(description)}</p>`
                );

            return;

        }

        throw new Error("Écran introuvable");

    } catch (error) {

        console.error("MEKA :", error);

        contentArea.innerHTML = `
            <section class="panel">

                <h2>Erreur</h2>

                <p class="error">
                    ${escapeHTML(error.message)}
                </p>

                <a href="#/">
                    Retour à l'accueil
                </a>

            </section>
        `;

    }

}

/* =========================================================
   BARRE DE RECHERCHE
   ========================================================= */

document.getElementById("searchForm")
    ?.addEventListener("submit", event => {

        event.preventDefault();

        const query = document
            .getElementById("searchInput")
            .value
            .trim();

        if (query) {

            window.location.hash =
                "#/search/" +
                encodeURIComponent(query);

        }

    });

/* =========================================================
   ADMINISTRATION
   ========================================================= */

document.getElementById("adminBtn")
    ?.addEventListener("click", () => {

        document
            .getElementById("adminModal")
            ?.showModal();

    });

/* =========================================================
   AGRANDISSEMENT DES PHOTOS
   ========================================================= */

document.addEventListener(
    "click",
    event => {

        const button = event.target.closest(
            "[data-photo]"
        );

        if (!button) {
            return;
        }

        const modal =
            document.getElementById("photoModal");

        const image =
            document.getElementById("largePhoto");

        const caption =
            document.getElementById("photoCaption");

        if (!modal || !image || !caption) {
            return;
        }

        image.src =
            button.dataset.photo;

        image.alt =
            button.dataset.caption ||
            "Photo technique";

        caption.textContent =
            button.dataset.caption || "";

        modal.showModal();

    }
);

/* =========================================================
   NAVIGATION
   ========================================================= */

window.addEventListener(
    "hashchange",
    renderRoute
);

/* =========================================================
   DÉMARRAGE
   ========================================================= */

renderRoute();
