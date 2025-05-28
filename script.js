import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

let scene, camera, renderer, controls;
let clock;
const raycaster = new THREE.Raycaster();
const mouse = new THREE.Vector2();

const ponyNameElement = document.getElementById('pony-name');
const prevPonyButton = document.getElementById('prev-pony');
const nextPonyButton = document.getElementById('next-pony');

let poniesData = []; 

const availableAssetPaths = [
    "/36e8e52b914e_Pony_Glitter_Sparkle.glb",
    "/59cd327e88c2_Dazzle_Party.glb",
    "/6817c5b03ba5_Pony_Cherry_Top.glb",
    "/91424b9ef85b_Pony_Glitter_Sparkle_Alt.glb",
    "/05a79b038992_Pony_Jewelbli.glb",
    "/3c136ecd8e0d_Pony_Newlon.glb"
];

let selectablePonyObjects = [];
let selectedPony = null;

const SELECTED_SCALE_FACTOR = 1.2;
const SELECTED_Z_OFFSET = 0.8; // Move towards camera slightly more

const VISIBLE_PONY_COUNT = 5;
const PONY_SPACING = 2.0; // Spacing between ponies
let currentPonyStartIndex = 0;
let modelsLoadedCount = 0;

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
                originalPosition: new THREE.Vector3(0, 0, 0) // Y and Z, X is dynamic
            });
        }
    });

    if (poniesData.length === 0) {
        console.warn("No pony assets found or matched the naming convention.");
        ponyNameElement.textContent = "No ponies available.";
        prevPonyButton.style.display = 'none';
        nextPonyButton.style.display = 'none';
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
    camera.position.set(0, 1.5, 9); // Adjusted for 5 ponies view

    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(window.devicePixelRatio);
    document.body.appendChild(renderer.domElement);

    controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.8, 0); 
    controls.enableDamping = true;
    controls.minDistance = 4;  // Adjusted minDistance
    controls.maxDistance = 20; // Adjusted maxDistance
    controls.enablePan = false; 

    const ambientLight = new THREE.AmbientLight(0xffffff, 1.2);
    scene.add(ambientLight);
    const directionalLight = new THREE.DirectionalLight(0xffffff, 1.5);
    directionalLight.position.set(3, 5, 4);
    scene.add(directionalLight);
    
    loadModels();

    window.addEventListener('resize', onWindowResize);
    document.addEventListener('click', onClick);
    prevPonyButton.addEventListener('click', panLeft);
    nextPonyButton.addEventListener('click', panRight);
}

function loadModels() {
    const loader = new GLTFLoader();
    const modelBaseScale = 1.3;
    modelsLoadedCount = 0;

    if (poniesData.length === 0) { // Ensure this check for empty data early
        updatePonyDisplay();
        updateArrowStates();
        return;
    }

    poniesData.forEach((pony) => {
        loader.load(pony.url, (gltf) => {
            const model = gltf.scene;
            pony.model = model;

            model.scale.set(modelBaseScale, modelBaseScale, modelBaseScale);
            pony.originalScale.copy(model.scale);
            // Y and Z are from originalPosition (defaults to 0,0,0), X will be set by updatePonyDisplay
            // model.position.set(0, pony.originalPosition.y, pony.originalPosition.z); 
            model.rotation.y = Math.PI; 

            model.userData.ponyData = pony;
            scene.add(model); // Add all models to scene, visibility handled by updatePonyDisplay

            if (gltf.animations && gltf.animations.length) {
                pony.mixer = new THREE.AnimationMixer(model);
                const idleAnimation = gltf.animations.find(clip => clip.name.toLowerCase().includes('idle')) || gltf.animations[0];
                if (idleAnimation) {
                    pony.mixer.clipAction(idleAnimation).play();
                }
            }
            
            modelsLoadedCount++;
            if (modelsLoadedCount === poniesData.length) {
                updatePonyDisplay();
                updateArrowStates();
            }
        }, undefined, (error) => {
            console.error(`Error loading ${pony.name}:`, error);
            modelsLoadedCount++;
            if (modelsLoadedCount === poniesData.length) {
                updatePonyDisplay();
                updateArrowStates();
            }
        });
    });
}

function updatePonyDisplay() {
    // Deselect pony if it's panned out of view
    if (selectedPony) {
        const selectedPonyGlobalIndex = poniesData.indexOf(selectedPony);
        // Check if selectedPony exists in poniesData before proceeding
        if (selectedPonyGlobalIndex !== -1 && 
            (selectedPonyGlobalIndex < currentPonyStartIndex || selectedPonyGlobalIndex >= currentPonyStartIndex + VISIBLE_PONY_COUNT)) {
            
            if (selectedPony.model) { // Ensure model exists
                selectedPony.model.scale.copy(selectedPony.originalScale);
                selectedPony.model.position.z = selectedPony.originalPosition.z;
            }
            selectedPony = null;
            ponyNameElement.textContent = "Select a Pony";
        }
    }

    selectablePonyObjects.length = 0; // Clear the array

    // Calculate how many ponies will actually be shown in this "page"
    const numActuallyDisplayed = Math.min(VISIBLE_PONY_COUNT, poniesData.length - currentPonyStartIndex);

    poniesData.forEach((pony, globalIndex) => {
        if (!pony.model) return; // Skip if model failed to load or doesn't exist

        const isVisible = globalIndex >= currentPonyStartIndex && globalIndex < currentPonyStartIndex + VISIBLE_PONY_COUNT;
        pony.model.visible = isVisible;

        if (isVisible) {
            const displayIndex = globalIndex - currentPonyStartIndex;
            // Center the group of currently visible ponies
            const xPos = (displayIndex - (numActuallyDisplayed - 1) / 2) * PONY_SPACING;
            
            pony.model.position.set(xPos, pony.originalPosition.y, pony.originalPosition.z);
            pony.model.scale.copy(pony.originalScale);

            // If this pony is the (still) selected one, re-apply selection transformations
            if (pony === selectedPony && selectedPony.model) { // ensure selectedPony.model exists
                selectedPony.model.scale.multiplyScalar(SELECTED_SCALE_FACTOR);
                selectedPony.model.position.z = selectedPony.originalPosition.z + SELECTED_Z_OFFSET;
            }
            
            selectablePonyObjects.push(pony.model);
        }
    });
}

function updateArrowStates() {
    if (poniesData.length === 0) {
        prevPonyButton.disabled = true;
        nextPonyButton.disabled = true;
        prevPonyButton.style.display = 'none'; // Hide if no ponies
        nextPonyButton.style.display = 'none';
        return;
    }
    
    prevPonyButton.style.display = 'block';
    nextPonyButton.style.display = 'block';

    prevPonyButton.disabled = currentPonyStartIndex === 0;
    
    const maxStartIndex = Math.max(0, poniesData.length - VISIBLE_PONY_COUNT);
    nextPonyButton.disabled = currentPonyStartIndex >= maxStartIndex || poniesData.length <= VISIBLE_PONY_COUNT;
}

function panLeft() {
    if (currentPonyStartIndex > 0) {
        currentPonyStartIndex--;
        updatePonyDisplay();
        updateArrowStates();
    }
}

function panRight() {
    const maxStartIndex = Math.max(0, poniesData.length - VISIBLE_PONY_COUNT);
    if (currentPonyStartIndex < maxStartIndex) {
        currentPonyStartIndex++;
        updatePonyDisplay();
        updateArrowStates();
    }
}

function onClick(event) {
    // Prevent raycasting if click is on UI elements like arrows
    if (event.target.classList.contains('arrow-button')) {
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

function selectPony(ponyToSelect) {
    if (selectedPony === ponyToSelect) { 
        return;
    }

    if (selectedPony && selectedPony.model) {
        selectedPony.model.scale.copy(selectedPony.originalScale);
        selectedPony.model.position.z = selectedPony.originalPosition.z;
    }

    selectedPony = ponyToSelect;
    if (selectedPony && selectedPony.model) {
        // Scale and Z offset are applied relative to its current carousel position
        // updatePonyDisplay ensures base position/scale are correct before this
        selectedPony.model.scale.copy(selectedPony.originalScale).multiplyScalar(SELECTED_SCALE_FACTOR);
        selectedPony.model.position.z = selectedPony.originalPosition.z + SELECTED_Z_OFFSET;
        
        ponyNameElement.textContent = selectedPony.name;
        // controls.target.set(selectedPony.model.position.x, selectedPony.originalPosition.y + 0.8, selectedPony.originalPosition.z); 
    } else {
        ponyNameElement.textContent = "Select a Pony";
    }
}

function onWindowResize() {
    camera.aspect = window.innerWidth / window.innerHeight;
    camera.updateProjectionMatrix();
    renderer.setSize(window.innerWidth, window.innerHeight);
    // No need to call updatePonyDisplay here as positions are relative to world, not screen pixels
}

function animate() {
    requestAnimationFrame(animate);
    const delta = clock.getDelta();

    controls.update(); 

    poniesData.forEach(pony => {
        if (pony.model && pony.model.visible) { // Only animate visible ponies
            if (pony.mixer) {
                pony.mixer.update(delta);
            } else { // Gentle rotation for non-animated visible ponies
                // This existing logic can be simplified or made consistent
                if (pony !== selectedPony) {
                     pony.model.rotation.y += 0.003;
                } else {
                     pony.model.rotation.y += 0.001; 
                }
            }
        }
    });

    renderer.render(scene, camera);
}