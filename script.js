import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

let scene, camera, renderer, controls;
let clock;
const raycaster = new THREE.Raycaster();
const mouse = new THREE.Vector2();

const ponyNameElement = document.getElementById('pony-name');
const panLeftButton = document.getElementById('pan-left');
const panRightButton = document.getElementById('pan-right');

let poniesData = []; 

const availableAssetPaths = [
    "/36e8e52b914e_Pony_Glitter_Sparkle.glb",
    "/59cd327e88c2_Pony_Dazzle_Party.glb", 
    "/6817c5b03ba5_Pony_Cherry_Top.glb",
    "/91424b9ef85b_Pony_Glitter_Sparkle_Alt.glb",
    "/05a79b038992_Pony_Jewelbli.glb",
    "/3c136ecd8e0d_Pony_Newlon.glb",
    "/0d6fe421ac9e_Pony_Alicorn_Has_Horns_and_Wings (1).glb",
    "/fdd08dbc5a59_Pony_Kitty_only_white_on_its_ski.glb",
    "/15e2ec61460d_Pony_Alicorn_Has_Horns_and_Wings (1).glb",
    "/ec13daf3fe9b_Pony_Alicorn_Has_Horns_and_Wings (1).glb"
];

let selectablePonyObjects = [];
let selectedPony = null;
let ponyGroup; 

let currentViewCenterIndex = 0;
let targetPonyGroupX = 0;
const PONY_SPACING = 2.5; 
const MODEL_BASE_SCALE = 1.3;
const PAN_ANIMATION_SPEED = 5.0; 

const SELECTED_SCALE_FACTOR = 1.2;
const SELECTED_Z_OFFSET = 0.5; 

function parsePonyNameFromPath(filePath) {
    const filename = filePath.substring(filePath.lastIndexOf('/') + 1);
    const nameWithoutExtension = filename.replace('.glb', '');
    const parts = nameWithoutExtension.split('_');

    if (parts.length >= 3 && parts[1].toLowerCase() === 'pony') {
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
                originalPosition: new THREE.Vector3() 
            });
        }
    });

    if (poniesData.length === 0) {
        console.warn("No pony assets found or matched the naming convention.");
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
    camera.position.set(0, -0.5, 3.5); 

    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(window.devicePixelRatio);
    document.body.appendChild(renderer.domElement);

    controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.8, 0); 
    controls.enableDamping = true;
    controls.minDistance = 1.5; 
    controls.maxDistance = 10; 
    controls.enablePan = false; 

    const ambientLight = new THREE.AmbientLight(0xffffff, 1.2);
    scene.add(ambientLight);
    const directionalLight = new THREE.DirectionalLight(0xffffff, 1.5);
    directionalLight.position.set(3, 5, 4);
    scene.add(directionalLight);
    
    ponyGroup = new THREE.Group();
    scene.add(ponyGroup);

    currentViewCenterIndex = 0; 
    if (poniesData.length > 0) {
        targetPonyGroupX = -currentViewCenterIndex * PONY_SPACING;
        ponyGroup.position.x = targetPonyGroupX; 
    }

    loadModels();

    window.addEventListener('resize', onWindowResize);
    document.addEventListener('click', onClick);
    panLeftButton.addEventListener('click', panLeft);
    panRightButton.addEventListener('click', panRight);

    updatePanButtonStates();
}

function loadModels() {
    const loader = new GLTFLoader();

    poniesData.forEach((pony, index) => {
        loader.load(pony.url, (gltf) => {
            const model = gltf.scene;
            pony.model = model;

            model.scale.set(MODEL_BASE_SCALE, MODEL_BASE_SCALE, MODEL_BASE_SCALE);
            
            const xPos = index * PONY_SPACING;
            model.position.set(xPos, 0, 0); 
            pony.originalPosition.copy(model.position); 
            pony.originalScale.copy(model.scale);

            model.rotation.y = Math.PI; 

            model.userData.ponyData = pony; 
            model.userData.ponyIndex = index; 
            selectablePonyObjects.push(model); 
            
            ponyGroup.add(model); 

            if (gltf.animations && gltf.animations.length) {
                pony.mixer = new THREE.AnimationMixer(model);
                const idleAnimation = gltf.animations.find(clip => clip.name.toLowerCase().includes('idle')) || gltf.animations[0];
                if (idleAnimation) {
                    pony.mixer.clipAction(idleAnimation).play();
                }
            }
            
            if (index === poniesData.length - 1) {
                updatePanButtonStates(); 
            }
        }, undefined, (error) => {
            console.error(`Error loading ${pony.name}:`, error);
        });
    });
}

function onClick(event) {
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
        selectedPony.model.scale.copy(selectedPony.originalScale).multiplyScalar(SELECTED_SCALE_FACTOR);
        selectedPony.model.position.z = selectedPony.originalPosition.z + SELECTED_Z_OFFSET; 
        
        ponyNameElement.textContent = selectedPony.name;

        const selectedIndex = poniesData.indexOf(selectedPony);
        if (selectedIndex !== -1) {
            currentViewCenterIndex = selectedIndex;
            targetPonyGroupX = -currentViewCenterIndex * PONY_SPACING;
            updatePanButtonStates();
        }
    } else {
        ponyNameElement.textContent = "Select a Pony";
    }
}

function panLeft() {
    if (currentViewCenterIndex > 0) {
        currentViewCenterIndex--;
        targetPonyGroupX = -currentViewCenterIndex * PONY_SPACING;
        updatePanButtonStates();
    }
}

function panRight() {
    if (poniesData.length > 0 && currentViewCenterIndex < poniesData.length - 1) {
        currentViewCenterIndex++;
        targetPonyGroupX = -currentViewCenterIndex * PONY_SPACING;
        updatePanButtonStates();
    }
}

function updatePanButtonStates() {
    if (poniesData.length <= 1) {
        panLeftButton.disabled = true;
        panRightButton.disabled = true;
    } else {
        panLeftButton.disabled = currentViewCenterIndex === 0;
        panRightButton.disabled = currentViewCenterIndex === poniesData.length - 1;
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

    if (ponyGroup) {
        const panLerpFactor = Math.min(PAN_ANIMATION_SPEED * delta, 1); 
        ponyGroup.position.x = THREE.MathUtils.lerp(ponyGroup.position.x, targetPonyGroupX, panLerpFactor);
    }

    poniesData.forEach(pony => {
        if (pony.mixer) {
            pony.mixer.update(delta);
        } else if (pony.model && pony !== selectedPony) { 
        } else if (pony.model && pony === selectedPony) { 
        }
    });

    renderer.render(scene, camera);
}