import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

let scene, camera, renderer, controls;
let clock;
const raycaster = new THREE.Raycaster();
const mouse = new THREE.Vector2();

const ponyNameElement = document.getElementById('pony-name');
let leftArrowEl, rightArrowEl;

let poniesData = []; 

const availableAssetPaths = [
    "/36e8e52b914e_Pony_Glitter_Sparkle.glb",
    "/59cd327e88c2_Pony_Dazzle_Party.glb",
    "/6817c5b03ba5_Pony_Cherry_Top.glb",
    "/91424b9ef85b_Pony_Glitter_Sparkle_Alt.glb",
    "/05a79b038992_Pony_Jewelbli.glb",
    "/3c136ecd8e0d_Pony_Newlon.glb"
];

let selectablePonyObjects = [];
let selectedPony = null;
let currentlyDisplayedModels = []; // Keep track of models currently in the scene

const SELECTED_SCALE_FACTOR = 1.2;
const SELECTED_Z_OFFSET = 0.5; 

const VISIBLE_PONY_COUNT = 5;
let currentPonyStartIndex = 0; // Index in poniesData for the first displayed pony
const PONY_SPACING = 2.5; // Adjusted spacing for potentially 5 ponies
const MODEL_BASE_SCALE = 1.3;

function parsePonyNameFromPath(filePath) {
    const filename = filePath.substring(filePath.lastIndexOf('/') + 1);
    const nameWithoutExtension = filename.replace('.glb', '');
    const parts = nameWithoutExtension.split('_');

    if (parts.length > 2 && parts[1].toLowerCase() === 'pony') {
        return parts.slice(2).join(' ');
    }
    return nameWithoutExtension.replace(/_/g, ' '); 
}

function discoverPonyAssets() {
    availableAssetPaths.forEach(path => {
        const filename = path.substring(path.lastIndexOf('/') + 1);
        if (filename.toLowerCase().includes("_pony_") && filename.toLowerCase().endsWith(".glb")) {
            const name = parsePonyNameFromPath(path);
            poniesData.push({
                name: name,
                url: path,
                model: null,
                mixer: null,
                originalScale: new THREE.Vector3(),
                originalPosition: new THREE.Vector3() // Will store its current base position in carousel
            });
        }
    });

    if (poniesData.length === 0) {
        ponyNameElement.textContent = "No ponies available.";
    }
}

discoverPonyAssets();
init();
animate();

function init() {
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x87CEEB); 
    clock = new THREE.Clock();

    camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 1000);
    camera.position.set(0, 1.5, 9); // Slightly further back for 5 ponies

    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(window.devicePixelRatio);
    document.body.appendChild(renderer.domElement);

    controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.8, 0); 
    controls.enableDamping = true;
    controls.minDistance = 3;
    controls.maxDistance = 20; // Increased max distance
    controls.enablePan = false;

    const ambientLight = new THREE.AmbientLight(0xffffff, 1.2);
    scene.add(ambientLight);
    const directionalLight = new THREE.DirectionalLight(0xffffff, 1.5);
    directionalLight.position.set(3, 5, 4);
    scene.add(directionalLight);
    
    leftArrowEl = document.getElementById('arrow-left');
    rightArrowEl = document.getElementById('arrow-right');

    leftArrowEl.addEventListener('click', panLeft);
    rightArrowEl.addEventListener('click', panRight);

    loadAllModels();

    window.addEventListener('resize', onWindowResize);
    document.addEventListener('click', onClick);
}

function loadAllModels() {
    const loader = new GLTFLoader();
    
    if (poniesData.length === 0) {
        updateCarouselControls(); // Hide arrows if no ponies
        return;
    }

    const loadPromises = poniesData.map(pony => {
        return new Promise((resolve, reject) => {
            loader.load(pony.url, (gltf) => {
                const model = gltf.scene;
                pony.model = model;

                model.scale.set(MODEL_BASE_SCALE, MODEL_BASE_SCALE, MODEL_BASE_SCALE);
                pony.originalScale.copy(model.scale); 

                model.rotation.y = Math.PI; 
                model.userData.ponyData = pony;

                if (gltf.animations && gltf.animations.length) {
                    pony.mixer = new THREE.AnimationMixer(model);
                    const idleAnimation = gltf.animations.find(clip => clip.name.toLowerCase().includes('idle')) || gltf.animations[0];
                    if (idleAnimation) {
                        pony.mixer.clipAction(idleAnimation).play();
                    }
                }
                resolve();
            }, undefined, (error) => {
                console.error(`Error loading ${pony.name}:`, error);
                reject(error); // Pony will be skipped
            });
        });
    });

    Promise.all(loadPromises.map(p => p.catch(e => e))) // Continue even if some fail
        .then(() => {
            // Filter out ponies that failed to load model
            poniesData = poniesData.filter(p => p.model);
            console.log(`${poniesData.length} ponies successfully processed.`);
            updateDisplayedPonies();
            updateCarouselControls();
        });
}

function updateDisplayedPonies() {
    deselectCurrentPony(); 

    // Remove previously displayed models from scene
    currentlyDisplayedModels.forEach(model => scene.remove(model));
    currentlyDisplayedModels = [];
    selectablePonyObjects = [];

    if (poniesData.length === 0) {
        ponyNameElement.textContent = "No ponies available.";
        updateCarouselControls();
        return;
    }
    
    const numToDisplay = Math.min(VISIBLE_PONY_COUNT, poniesData.length);

    for (let i = 0; i < numToDisplay; i++) {
        const actualPonyIndex = (currentPonyStartIndex + i) % poniesData.length;
        const ponyData = poniesData[actualPonyIndex];

        if (ponyData && ponyData.model) {
            const model = ponyData.model;
            
            // Calculate position based on its display order (i)
            const xPos = (i - (numToDisplay - 1) / 2) * PONY_SPACING;
            model.position.set(xPos, 0, 0);
            ponyData.originalPosition.copy(model.position); // Store this as its base carousel position

            // Reset scale and Z position (in case it was selected)
            model.scale.copy(ponyData.originalScale);
            model.position.z = ponyData.originalPosition.z; // Should be 0 from the set above

            scene.add(model);
            selectablePonyObjects.push(model);
            currentlyDisplayedModels.push(model);
        }
    }
}

function updateCarouselControls() {
    if (!leftArrowEl || !rightArrowEl) return;

    if (poniesData.length <= VISIBLE_PONY_COUNT) {
        leftArrowEl.style.display = 'none';
        rightArrowEl.style.display = 'none';
    } else {
        leftArrowEl.style.display = 'block';
        rightArrowEl.style.display = 'block';
        // For circular carousel, arrows are always enabled if there are more ponies than visible
        // leftArrowEl.disabled = false;
        // rightArrowEl.disabled = false;
    }
}

function panLeft() {
    if (poniesData.length <= VISIBLE_PONY_COUNT) return;
    currentPonyStartIndex = (currentPonyStartIndex - 1 + poniesData.length) % poniesData.length;
    updateDisplayedPonies();
}

function panRight() {
    if (poniesData.length <= VISIBLE_PONY_COUNT) return;
    currentPonyStartIndex = (currentPonyStartIndex + 1) % poniesData.length;
    updateDisplayedPonies();
}


function onClick(event) {
    // Prevent click processing if clicking on UI elements like arrows
    if (event.target.classList.contains('carousel-arrow')) {
        return;
    }

    mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
    mouse.y = - (event.clientY / window.innerHeight) * 2 + 1;

    raycaster.setFromCamera(mouse, camera);
    const intersects = raycaster.intersectObjects(selectablePonyObjects, true); 

    if (intersects.length > 0) {
        let clickedObject = intersects[0].object;
        let clickedPonyData = null;

        while (clickedObject) {
            if (clickedObject.userData && clickedObject.userData.ponyData) {
                clickedPonyData = clickedObject.userData.ponyData;
                break;
            }
            clickedObject = clickedObject.parent;
        }
        
        if (clickedPonyData) {
            selectPony(clickedPonyData);
        }
    }
}

function deselectCurrentPony() {
    if (selectedPony && selectedPony.model) {
        selectedPony.model.scale.copy(selectedPony.originalScale);
        selectedPony.model.position.z = selectedPony.originalPosition.z; // Reset to its carousel slot Z
    }
    selectedPony = null;
    ponyNameElement.textContent = "Select a Pony";
}

function selectPony(ponyToSelect) {
    if (selectedPony === ponyToSelect) {
        return;
    }

    deselectCurrentPony(); // Deselect previous one

    selectedPony = ponyToSelect;
    if (selectedPony && selectedPony.model) {
        // originalPosition.z is its current depth in the carousel (should be 0)
        // originalScale is its base scale
        selectedPony.model.scale.copy(selectedPony.originalScale).multiplyScalar(SELECTED_SCALE_FACTOR);
        selectedPony.model.position.z = selectedPony.originalPosition.z + SELECTED_Z_OFFSET;
        
        ponyNameElement.textContent = selectedPony.name;
    }
}

function onWindowResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
}

function animate() {
    requestAnimationFrame(animate);
    const delta = clock.getDelta();

    controls.update(); 

    // Animate only ponies currently in the scene
    currentlyDisplayedModels.forEach(model => {
        const pony = model.userData.ponyData; // Get the pony data associated with this model
        if (pony) { // Check if ponyData exists
            if (pony.mixer) {
                pony.mixer.update(delta);
            } else { // If no animation, apply gentle rotation
                if (pony !== selectedPony) {
                    model.rotation.y += 0.003;
                } else { // Selected pony
                    model.rotation.y += 0.001; 
                }
            }
        }
    });

    renderer.render(scene, camera);
}