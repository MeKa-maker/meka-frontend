/* =====================================================
   MEKA RTG & STS
   Frontend V1 Premium
   ===================================================== */

const API_BASE =
"https://meka-rtg-sts.kauljeancharles.workers.dev";

const contentArea =
document.getElementById("contentArea");

const breadcrumb =
document.getElementById("breadcrumb");

const adminBtn =
document.getElementById("adminBtn");

const adminModal =
document.getElementById("adminModal");

const closeAdminBtn =
document.getElementById("closeAdminBtn");

/* =====================================================
   ADMIN
   ===================================================== */

adminBtn?.addEventListener(
    "click",
    () => {
        adminModal.style.display = "flex";
    }
);

closeAdminBtn?.addEventListener(
    "click",
    () => {
        adminModal.style.display = "none";
    }
);

window.addEventListener(
    "click",
    (event) => {

        if(event.target === adminModal){

            adminModal.style.display = "none";

        }

    }
);

/* =====================================================
   HOME
   ===================================================== */

function showWelcome(){

    breadcrumb.innerHTML = "";

    contentArea.innerHTML = `
        <div class="welcome-card">

            <h2>
                Bienvenue dans MEKA
            </h2>

            <p>
                Sélectionnez RTG ou STS
                pour consulter la base de connaissances.
            </p>

        </div>
    `;
}

/* =====================================================
   RTG
   ===================================================== */

async function loadRTG(){

    try{

        breadcrumb.innerHTML =
            "Accueil / RTG";

        const response =
            await fetch(
                `${API_BASE}/engines`
            );

        const engines =
            await response.json();

        const rtg =
            engines.filter(
                e => e.category === "RTG"
            );

        renderEngineList(
            rtg,
            "RTG"
        );

    }
    catch(error){

        showError(error);

    }

}

/* =====================================================
   STS
   ===================================================== */

async function loadSTS(){

    try{

        breadcrumb.innerHTML =
            "Accueil / STS";

        const response =
            await fetch(
                `${API_BASE}/engines`
            );

        const engines =
            await response.json();

        const sts =
            engines.filter(
                e => e.category === "STS"
            );

        renderEngineList(
            sts,
            "STS"
        );

    }
    catch(error){

        showError(error);

    }

}

/* =====================================================
   ENGINE LIST
   ===================================================== */

function renderEngineList(
    engines,
    category
){

    let html = `
        <div class="welcome-card">

            <h2>
            ${category}
            </h2>

            <div class="list-container">
    `;

    engines.forEach(engine => {

        html += `
            <div
                class="list-item"
                onclick="loadFunctions(
                    ${engine.id},
                    '${engine.name}'
                )">

                <strong>
                    ${engine.name}
                </strong>

            </div>
        `;

    });

    html += `
            </div>

        </div>
    `;

    contentArea.innerHTML = html;
}

/* =====================================================
   FUNCTIONS
   ===================================================== */

async function loadFunctions(
    engineId,
    engineName
){

    try{

        breadcrumb.innerHTML =
            `Accueil / ${engineName}`;

        const response =
            await fetch(
                `${API_BASE}/functions`
            );

        const functions =
            await response.json();

        const engineFunctions =
            functions.filter(
                f =>
                f.engine_name === engineName
            );

        let html = `
            <div class="welcome-card">

                <h2>
                    ${engineName}
                </h2>

                <h3>
                    Fonctions
                </h3>

                <div class="list-container">
        `;

        engineFunctions.forEach(f => {

            html += `
                <div
                    class="list-item"
                    onclick="
                        loadMotors(
                            ${f.id},
                            '${f.name}',
                            '${engineName}'
                        )
                    ">

                    <strong>
                        ${f.name}
                    </strong>

                    <br>

                    ${f.function_type}

                </div>
            `;

        });

        html += `
                </div>
            </div>
        `;

        contentArea.innerHTML = html;

    }
    catch(error){

        showError(error);

    }

}

/* =====================================================
   MOTORS
   ===================================================== */

async function loadMotors(
    functionId,
    functionName,
    engineName
){

    try{

        breadcrumb.innerHTML =
            `Accueil / ${engineName} / ${functionName}`;

        const response =
            await fetch(
                `${API_BASE}/motors?function_id=${functionId}`
            );

        const motors =
            await response.json();

        let html = `
            <div class="welcome-card">

                <h2>
                    ${functionName}
                </h2>

                <h3>
                    Moteurs
                </h3>

                <div class="list-container">
        `;

        motors.forEach(motor => {

            html += `
                <div
                    class="list-item"
                    onclick="
                    loadMotorDetails(
                        ${motor.id},
                        '${motor.name}'
                    )">

                    <strong>
                        ${motor.name}
                    </strong>

                    <br>

                    ${motor.description || ''}

                </div>
            `;

        });

        html += `
                </div>

            </div>
        `;

        contentArea.innerHTML =
            html;

    }
    catch(error){

        showError(error);

    }

}

/* =====================================================
   MOTOR DETAILS
   ===================================================== */

async function loadMotorDetails(
    motorId,
    motorName
){

    try{

        breadcrumb.innerHTML =
            `Moteur / ${motorName}`;

        const encoders =
            await fetch(
                `${API_BASE}/encoders?motor_id=${motorId}`
            )
            .then(r => r.json());

        const sensors =
            await fetch(
                `${API_BASE}/motor-sensors?motor_id=${motorId}`
            )
            .then(r => r.json());

        const limits =
            await fetch(
                `${API_BASE}/motor-limit-switches?motor_id=${motorId}`
            )
            .then(r => r.json());

        let html = `
            <div class="welcome-card">

                <h2>
                    ${motorName}
                </h2>

                <hr><br>

                <h3>
                    Codeurs
                </h3>

                <div class="list-container">
        `;

        encoders.forEach(item => {

            html += `
                <div class="list-item">

                    ${item.name}

                </div>
            `;

        });

        html += `
                </div>

                <br>

                <h3>
                    Capteurs moteur
                </h3>

                <div class="list-container">
        `;

        sensors.forEach(item => {

            html += `
                <div class="list-item">

                    ${item.name}

                </div>
            `;

        });

        html += `
                </div>

                <br>

                <h3>
                    Limit Switch moteur
                </h3>

                <div class="list-container">
        `;

        limits.forEach(item => {

            html += `
                <div class="list-item">

                    ${item.name}

                </div>
            `;

        });

        html += `
                </div>

            </div>
        `;

        contentArea.innerHTML =
            html;

    }
    catch(error){

        showError(error);

    }

}

/* =====================================================
   SEARCH
   ===================================================== */

document
.getElementById("searchInput")
?.addEventListener(
    "keyup",
    function(event){

        if(
            event.key === "Enter"
        ){

            alert(
                "Recherche globale prévue V2"
            );

        }

    }
);

/* =====================================================
   SIDEBAR
   ===================================================== */

document
.getElementById("documentsBtn")
?.addEventListener(
    "click",
    () => {

        breadcrumb.innerHTML =
            "Documents";

        contentArea.innerHTML = `
            <div class="welcome-card">

                <h2>
                    Documents
                </h2>

                <p>
                    Module en cours de développement.
                </p>

            </div>
        `;
    }
);

document
.getElementById("trainingsBtn")
?.addEventListener(
    "click",
    () => {

        breadcrumb.innerHTML =
            "Formations";

        contentArea.innerHTML = `
            <div class="welcome-card">

                <h2>
                    Formations
                </h2>

                <p>
                    Module en cours de développement.
                </p>

            </div>
        `;
    }
);

document
.getElementById("photosBtn")
?.addEventListener(
    "click",
    () => {

        breadcrumb.innerHTML =
            "Photos";

        contentArea.innerHTML = `
            <div class="welcome-card">

                <h2>
                    Photos
                </h2>

                <p>
                    Les photos seront accessibles
                    via les composants.
                </p>

            </div>
        `;
    }
);

document
.getElementById("aboutBtn")
?.addEventListener(
    "click",
    () => {

        breadcrumb.innerHTML =
            "À propos";

        contentArea.innerHTML = `
            <div class="welcome-card">

                <h2>
                    MEKA RTG & STS
                </h2>

                <p>
                    Plateforme de capitalisation
                    des connaissances techniques
                    RTG et STS.

                </p>

            </div>
        `;
    }
);

/* =====================================================
   ERROR
   ===================================================== */

function showError(error){

    console.error(error);

    contentArea.innerHTML = `
        <div class="welcome-card">

            <h2>
                Erreur
            </h2>

            <p>
                ${error.message}
            </p>

        </div>
    `;
}

/* =====================================================
   START
   ===================================================== */

showWelcome();

