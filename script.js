import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';

let scene, camera, renderer, controls;
let clock;
const raycaster = new THREE.Raycaster();
const mouse = new THREE.Vector2();

const ponyNameElement = document.getElementById('pony-name');

const poniesData = [
    { name: "Glitter Sparkle", url: "/36e8e52b914e_Pony_Glitter_Sparkle.glb", model: null, mixer: null, originalScale: new THREE.Vector3(), originalPosition: new THREE.Vector3() },
    { name: "Dazzle Party", url: "/59cd327e88c2_Dazzle_Party.glb", model: null, mixer: null, originalScale: new THREE.Vector3(), originalPosition: new THREE.Vector3() },
    { name: "Cherry Top", url: "/6817c5b03ba5_Pony_Cherry_Top.glb", model: null, mixer: null, originalScale: new THREE.Vector3(), originalPosition: new THREE.Vector3() },
    { name: "Glitter Sparkle Alt", url: "/91424b9ef85b_Pony_Glitter_Sparkle_Alt.glb", model: null, mixer: null, originalScale: new THREE.Vector3(), originalPosition: new THREE.Vector3() }
];
let selectablePonyObjects = [];
let selectedPony = null;

const SELECTED_SCALE_FACTOR = 1.2;
const SELECTED_Z_OFFSET = 0.5; // Move towards camera

init();
animate();

function init() {
    // Scene
    scene = new THREE.Scene();
    scene.background = new THREE.Color(0x87CEEB); // Sky blue

    // Clock for animations
    clock = new THREE.Clock();

    // Camera
    camera = new THREE.PerspectiveCamera(60, window.innerWidth / window.innerHeight, 0.1, 1000);
    camera.position.set(0, 1.5, 7); // Adjusted for better view of 4 ponies

    // Renderer
    renderer = new THREE.WebGLRenderer({ antialias: true });
    renderer.setSize(window.innerWidth, window.innerHeight);
    renderer.setPixelRatio(window.devicePixelRatio);
    document.body.appendChild(renderer.domElement);

    // Controls
    controls = new OrbitControls(camera, renderer.domElement);
    controls.target.set(0, 0.8, 0); // Target center of the group, slightly up
    controls.enableDamping = true;
    controls.minDistance = 3;
    controls.maxDistance = 15;
    controls.enablePan = false; // Usually not needed for char select

    // Lighting
    const ambientLight = new THREE.AmbientLight(0xffffff, 1.2);
    scene.add(ambientLight);
    const directionalLight = new THREE.DirectionalLight(0xffffff, 1.5);
    directionalLight.position.set(3, 5, 4);
    directionalLight.castShadow = true; // Optional: if ponies cast shadows
    scene.add(directionalLight);
    
    // Optional: Configure shadow properties for directionalLight
    // directionalLight.shadow.mapSize.width = 1024;
    // directionalLight.shadow.mapSize.height = 1024;
    // directionalLight.shadow.camera.near = 0.5;
    // directionalLight.shadow.camera.far = 50;
    
    // renderer.shadowMap.enabled = true; // Enable shadows in renderer

    // Load models
    loadModels();

    // Event Listeners
    window.addEventListener('resize', onWindowResize);
    document.addEventListener('click', onClick);
}

function loadModels() {
    const loader = new GLTFLoader();
    const spacing = 2.0; // Spacing between ponies
    const modelBaseScale = 1.3; // Universal scale factor for models if needed

    poniesData.forEach((pony, index) => {
        loader.load(pony.url, (gltf) => {
            const model = gltf.scene;
            pony.model = model;

            // Initial transformations (scale, position, rotation)
            model.scale.set(modelBaseScale, modelBaseScale, modelBaseScale);
            
            const xPos = (index - (poniesData.length - 1) / 2) * spacing;
            model.position.set(xPos, 0, 0); // Position along X-axis, Y=0 is ground
            pony.originalPosition.copy(model.position);
            pony.originalScale.copy(model.scale);

            model.rotation.y = Math.PI; // Make them face the camera (-Z direction)

            // Store for raycasting and direct manipulation
            model.userData.ponyData = pony;
            selectablePonyObjects.push(model);
            
            scene.add(model);

            // Setup animations if any
            if (gltf.animations && gltf.animations.length) {
                pony.mixer = new THREE.AnimationMixer(model);
                // Play all animations or a specific idle one if named
                const idleAnimation = gltf.animations.find(clip => clip.name.toLowerCase().includes('idle')) || gltf.animations[0];
                if (idleAnimation) {
                    const action = pony.mixer.clipAction(idleAnimation);
                    action.play();
                }
            } else {
                // If no animation, add a slight hover/bob or rotation
                // This will be handled in animate loop if mixer is null
            }

        }, undefined, (error) => {
            console.error(`Error loading ${pony.name}:`, error);
        });
    });
}

function onClick(event) {
    // Calculate mouse position in normalized device coordinates (-1 to +1) for both components
    mouse.x = (event.clientX / window.innerWidth) * 2 - 1;
    mouse.y = - (event.clientY / window.innerHeight) * 2 + 1;

    raycaster.setFromCamera(mouse, camera);
    const intersects = raycaster.intersectObjects(selectablePonyObjects, true); // true for recursive

    if (intersects.length > 0) {
        let clickedObject = intersects[0].object;
        let clickedPonyData = null;

        // Traverse up to find the root model object that has ponyData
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
    if (selectedPony === ponyToSelect) { // Clicked on already selected pony
        // Optional: could deselect or do nothing
        return;
    }

    // Deselect previous pony
    if (selectedPony && selectedPony.model) {
        selectedPony.model.scale.copy(selectedPony.originalScale);
        selectedPony.model.position.z = selectedPony.originalPosition.z;
    }

    // Select new pony
    selectedPony = ponyToSelect;
    if (selectedPony && selectedPony.model) {
        selectedPony.model.scale.copy(selectedPony.originalScale).multiplyScalar(SELECTED_SCALE_FACTOR);
        selectedPony.model.position.z = selectedPony.originalPosition.z + SELECTED_Z_OFFSET;
        
        ponyNameElement.textContent = selectedPony.name;
        // Optional: Focus camera on selected pony
        // controls.target.set(selectedPony.model.position.x, 0.8, 0); 
    } else {
        ponyNameElement.textContent = "Select a Pony";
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

    controls.update(); // Only if enableDamping or autoRotate is true

    poniesData.forEach(pony => {
        if (pony.mixer) {
            pony.mixer.update(delta);
        } else if (pony.model && pony !== selectedPony) { // If no animation and not selected, add gentle rotation
            pony.model.rotation.y += 0.003;
        } else if (pony.model && pony === selectedPony) { // Selected pony might have a slightly faster/different idle
             pony.model.rotation.y += 0.001; // Slower rotation for focused view
        }
    });

    renderer.render(scene, camera);
}

