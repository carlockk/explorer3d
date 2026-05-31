import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Search, ArrowLeft, Loader2 } from 'lucide-react';

// ==========================================
// OPTIMIZACIÓN Y RECURSOS (POOLING)
// ==========================================
const loader = new THREE.TextureLoader();
const folderTexture = loader.load('carp.png');
const wordTex = loader.load('word.png'); 
const excelTex = loader.load('excel.png');
const pptTex = loader.load('pptx.png');
const appTex = loader.load('app.png');

const folderGeo = new THREE.PlaneGeometry(4, 4);
const fileGeo = new THREE.PlaneGeometry(3.5, 4);

const folderMat = new THREE.MeshStandardMaterial({ 
    map: folderTexture, 
    transparent: true,
    side: THREE.DoubleSide
});

const createFolderMesh = () => new THREE.Mesh(folderGeo, folderMat);

// NUEVO: Generador de miniaturas para videos
const generateVideoThumbnail = (url) => {
    return new Promise((resolve) => {
        const video = document.createElement('video');
        video.src = url;
        video.preload = 'metadata';
        video.currentTime = 1; // Capturar el segundo 1 del video
        video.muted = true;
        
        video.onloadeddata = () => {
            const canvas = document.createElement('canvas');
            canvas.width = 320;
            canvas.height = 180;
            const ctx = canvas.getContext('2d');
            ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
            resolve(canvas.toDataURL());
            video.remove();
        };
        video.onerror = () => resolve(null);
    });
};

const createTextLabel = (text) => {
    const canvas = document.createElement('canvas');
    const ctx = canvas.getContext('2d');
    canvas.width = 512; canvas.height = 128;
    ctx.fillStyle = 'white';
    ctx.font = 'bold 40px Inter, Arial';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.shadowColor = 'black';
    ctx.shadowBlur = 10;
    const display = text.length > 25 ? text.substring(0, 22) + '...' : text;
    ctx.fillText(display, 256, 64);
    const texture = new THREE.CanvasTexture(canvas);
    const material = new THREE.SpriteMaterial({ map: texture, transparent: true, depthTest: false });
    const sprite = new THREE.Sprite(material);
    sprite.scale.set(10, 2.5, 1);
    sprite.userData = { isLabel: true, texture, material };
    return sprite;
};

const Explorer3D = () => {
    const containerRef = useRef(null);
    const [currentPath, setCurrentPath] = useState('');
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');
    const [stats, setStats] = useState({ folders: 0, files: 0 });

    const sceneRef = useRef(new THREE.Scene());
    const cameraRef = useRef(new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 3000));
    const rendererRef = useRef(null);
    const objectsRef = useRef([]);
    const stateRef = useRef({
        cameraZ: 20, cameraX: 0, cameraY: 0,
        yaw: 0, pitch: 0,
        targetZ: 0, targetX: 0,
        mouseMove: { x: 0, y: 0 },
        isAnimating: false,
        keys: {},
        hoveredObject: null,
        isRightMouseDown: false,
        lastMousePos: { x: 0, y: 0 },
        lastRaycast: 0
    });

    const loadFolder = async (path) => {
        setLoading(true);
        resetCamera();
        const data = await window.api.readDir(path);
        setCurrentPath(path);
        setStats({
            folders: data.filter(i => i.isDirectory).length,
            files: data.filter(i => !i.isDirectory).length
        });
        create3DObjects(data);
        setLoading(false);
    };

    const resetCamera = () => {
        const state = stateRef.current;
        state.cameraZ = 20;
        state.cameraX = 0;
        state.cameraY = 0;
        state.yaw = 0;
        state.pitch = 0;
        state.isAnimating = false;
        if (cameraRef.current) {
            cameraRef.current.position.set(0, 0, 20);
            cameraRef.current.rotation.set(0, 0, 0);
        }
    };

    const clearScene = () => {
        objectsRef.current.forEach(obj => {
            obj.children.forEach(child => {
                if (child.userData?.isLabel) {
                    child.userData.texture.dispose();
                    child.userData.material.dispose();
                }
            });
            if (obj.material !== folderMat) {
                if (obj.material.map) obj.material.map.dispose();
                obj.material.dispose();
            }
            sceneRef.current.remove(obj);
        });
        objectsRef.current = [];
    };

    const create3DObjects = (items) => {
        clearScene();
        items.forEach((item, index) => {
            const column = (index % 5) - 2;
            const x = column * 25;
            const z = Math.floor(index / 5) * 25;
            const y = 0;

            let mesh;
            const ext = item.name.split('.').pop().toLowerCase();

            if (item.isDirectory) {
                mesh = createFolderMesh();
            } else {
                const material = new THREE.MeshStandardMaterial({ 
                    color: 0xffffff,
                    transparent: true,
                    side: THREE.DoubleSide
                });
                mesh = new THREE.Mesh(fileGeo, material);

                const isImage = /\.(jpg|jpeg|png|webp|gif)$/i.test(item.name);
                const isVideo = /\.(mp4|webm|mov|ogg)$/i.test(item.name);

                if (isImage) {
                    loader.load(`file:///${item.path.replace(/\\/g, '/')}`, (texture) => {
                        if (mesh.material) {
                            mesh.material.map = texture;
                            mesh.material.transparent = false;
                            mesh.material.needsUpdate = true;
                        }
                    });
                } else if (isVideo) {
                    generateVideoThumbnail(`file:///${item.path.replace(/\\/g, '/')}`).then(thumb => {
                        if (thumb && mesh.material) {
                            new THREE.TextureLoader().load(thumb, (texture) => {
                                mesh.material.map = texture;
                                mesh.material.transparent = false;
                                mesh.material.needsUpdate = true;
                            });
                        }
                    });
                } else {
                    window.api.getFileIcon(item.path).then(iconData => {
                        if (iconData && mesh.material) {
                            new THREE.TextureLoader().load(iconData, (texture) => {
                                mesh.material.map = texture;
                                mesh.material.needsUpdate = true;
                            });
                        }
                    });
                }
            }

            mesh.position.set(x, y, -z);
            mesh.userData = { ...item };
            const label = createTextLabel(item.name);
            label.position.set(0, -3.5, 0.2); 
            mesh.add(label);
            sceneRef.current.add(mesh);
            objectsRef.current.push(mesh);
        });
    };

    useEffect(() => {
        const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
        renderer.setSize(window.innerWidth, window.innerHeight);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
        renderer.setClearColor(0x000000, 1);
        sceneRef.current.background = new THREE.Color(0x000000);
        renderer.domElement.style.position = 'absolute';
        renderer.domElement.style.top = '0';
        renderer.domElement.style.left = '0';
        containerRef.current.appendChild(renderer.domElement);
        rendererRef.current = renderer;

        cameraRef.current.fov = 85;
        cameraRef.current.updateProjectionMatrix();

        const ambient = new THREE.AmbientLight(0xffffff, 1.2);
        sceneRef.current.add(ambient);
        const directional = new THREE.DirectionalLight(0xffffff, 0.6);
        directional.position.set(10, 20, 10);
        sceneRef.current.add(directional);

        const groundGeo = new THREE.PlaneGeometry(10000, 10000);
        const groundMat = new THREE.MeshStandardMaterial({ color: 0x000000, roughness: 1 });
        const ground = new THREE.Mesh(groundGeo, groundMat);
        ground.position.y = -6;
        ground.rotation.x = -Math.PI / 2;
        sceneRef.current.add(ground);

        const grid = new THREE.GridHelper(10000, 200, 0x222222, 0x111111);
        grid.position.y = -5.95;
        grid.material.transparent = true;
        grid.material.opacity = 0.3;
        sceneRef.current.add(grid);

        const raycaster = new THREE.Raycaster();
        const mouse = new THREE.Vector2();

        const onMouseMove = (e) => {
            const state = stateRef.current;
            const now = performance.now();
            if (state.isRightMouseDown) {
                const deltaX = e.clientX - state.lastMousePos.x;
                const deltaY = e.clientY - state.lastMousePos.y;
                if (e.ctrlKey) {
                    state.yaw -= deltaX * 0.005;
                    state.pitch -= deltaY * 0.005;
                    state.pitch = Math.max(-Math.PI/2, Math.min(Math.PI/2, state.pitch));
                } else {
                    state.cameraX -= deltaX * 0.1;
                    state.cameraY += deltaY * 0.1;
                }
                state.lastMousePos = { x: e.clientX, y: e.clientY };
                return; 
            }
            state.mouseMove = { x: (e.clientX / window.innerWidth - 0.5) * 6, y: (e.clientY / window.innerHeight - 0.5) * 3 };
            if (now - state.lastRaycast > 50) {
                state.lastRaycast = now;
                mouse.x = (e.clientX / window.innerWidth) * 2 - 1;
                mouse.y = -(e.clientY / window.innerHeight) * 2 + 1;
                raycaster.setFromCamera(mouse, cameraRef.current);
                const intersects = raycaster.intersectObjects(objectsRef.current, true);
                if (intersects.length > 0) {
                    let obj = intersects[0].object;
                    while (obj.parent && !obj.userData?.path) obj = obj.parent;
                    if (state.hoveredObject !== obj) {
                        if (state.hoveredObject) resetHover(state.hoveredObject);
                        state.hoveredObject = obj;
                        applyHover(obj);
                    }
                } else if (state.hoveredObject) {
                    resetHover(state.hoveredObject);
                    state.hoveredObject = null;
                }
            }
        };

        const applyHover = (obj) => {
            obj.scale.set(1.2, 1.2, 1.2);
            const label = obj.children.find(c => c.userData?.isLabel);
            if (label) label.scale.set(12, 3, 1);
        };
        const resetHover = (obj) => {
            obj.scale.set(1, 1, 1);
            const label = obj.children.find(c => c.userData?.isLabel);
            if (label) label.scale.set(10, 2.5, 1);
        };
        const onWheel = (e) => { if (!stateRef.current.isAnimating) stateRef.current.cameraZ += e.deltaY * 0.05; };
        const handleResize = () => { renderer.setSize(window.innerWidth, window.innerHeight); cameraRef.current.aspect = window.innerWidth / window.innerHeight; cameraRef.current.updateProjectionMatrix(); };
        const onMouseDown = (e) => { if (e.button === 2) { stateRef.current.isRightMouseDown = true; stateRef.current.lastMousePos = { x: e.clientX, y: e.clientY }; } };
        const onMouseUp = (e) => { if (e.button === 2) stateRef.current.isRightMouseDown = false; };
        const onContextMenu = (e) => e.preventDefault();
        const onKeyDown = (e) => stateRef.current.keys[e.key] = true;
        const onKeyUp = (e) => stateRef.current.keys[e.key] = false;

        window.addEventListener('resize', handleResize);
        window.addEventListener('mousedown', onMouseDown);
        window.addEventListener('mouseup', onMouseUp);
        window.addEventListener('contextmenu', onContextMenu);
        window.addEventListener('wheel', onWheel);
        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('keydown', onKeyDown);
        window.addEventListener('keyup', onKeyUp);

        const animate = () => {
            requestAnimationFrame(animate);
            const state = stateRef.current;
            cameraRef.current.position.x += (state.cameraX + (state.isRightMouseDown ? 0 : state.mouseMove.x) - cameraRef.current.position.x) * 0.1;
            cameraRef.current.position.y += (state.cameraY + (state.isRightMouseDown ? 0 : -state.mouseMove.y) - cameraRef.current.position.y) * 0.1;
            cameraRef.current.position.z += (state.cameraZ - cameraRef.current.position.z) * 0.1;
            const targetYaw = state.yaw + (state.isRightMouseDown ? 0 : -state.mouseMove.x * 0.005);
            const targetPitch = state.pitch + (state.isRightMouseDown ? 0 : -state.mouseMove.y * 0.005);
            cameraRef.current.rotation.set(targetPitch, targetYaw, 0, 'YXZ');
            if (state.isAnimating) {
                state.cameraZ += (state.targetZ - state.cameraZ) * 0.05;
                state.cameraX += (state.targetX - state.cameraX) * 0.05;
                if (Math.abs(state.targetZ - state.cameraZ) < 0.2) {
                    state.isAnimating = false;
                    if (state.targetFolder) loadFolder(state.targetFolder.path);
                    state.isSearchJump = false;
                }
            } else {
                if (state.keys['ArrowUp'] || state.keys['w']) state.cameraZ -= 1.5;
                if (state.keys['ArrowDown'] || state.keys['s']) state.cameraZ += 1.5;
            }
            renderer.render(sceneRef.current, cameraRef.current);
        };
        animate();
        window.api.getHomePath().then(home => loadFolder(home));
        return () => {
            window.removeEventListener('resize', handleResize);
            window.removeEventListener('mousedown', onMouseDown);
            window.removeEventListener('mouseup', onMouseUp);
            window.removeEventListener('contextmenu', onContextMenu);
            window.removeEventListener('wheel', onWheel);
            window.removeEventListener('mousemove', onMouseMove);
            window.removeEventListener('keydown', onKeyDown);
            window.removeEventListener('keyup', onKeyUp);
            clearScene();
            renderer.dispose();
        };
    }, []);

    const handleSearch = (e) => {
        const query = e.target.value.toLowerCase();
        setSearchTerm(query);
        if (!query) return;
        const found = objectsRef.current.find(obj => obj.userData?.name?.toLowerCase().includes(query));
        if (found) {
            const state = stateRef.current;
            state.isAnimating = true; state.isSearchJump = true; state.targetZ = found.position.z + 10; state.targetX = found.position.x;
        }
    };

    const handleMouseClick = (event) => {
        if (stateRef.current.isAnimating || stateRef.current.isRightMouseDown) return;
        const raycaster = new THREE.Raycaster();
        const mouse = new THREE.Vector2((event.clientX / window.innerWidth) * 2 - 1, -(event.clientY / window.innerHeight) * 2 + 1);
        raycaster.setFromCamera(mouse, cameraRef.current);
        const intersects = raycaster.intersectObjects(objectsRef.current, true);
        if (intersects.length > 0) {
            let clickedObj = intersects[0].object;
            while (clickedObj.parent && !clickedObj.userData?.path) clickedObj = clickedObj.parent;
            const item = clickedObj.userData;
            if (item?.isDirectory) {
                const state = stateRef.current;
                state.isAnimating = true; state.targetZ = clickedObj.position.z + 6; state.targetX = clickedObj.position.x; state.targetFolder = item;
            } else if (item?.path) {
                window.api.openFile(item.path);
            }
        }
    };

    return (
        <div className="w-screen h-screen relative bg-black overflow-hidden text-white font-sans selection:bg-cyber-cyan selection:text-black">
            <div ref={containerRef} onClick={handleMouseClick} className="absolute inset-0 cursor-crosshair" />
            <div className="absolute top-0 left-0 w-full p-8 flex justify-between items-start pointer-events-none z-10">
                <div className="flex flex-col gap-6 pointer-events-auto">
                    <div className="bg-black/60 backdrop-blur-2xl border border-white/5 p-6 rounded-3xl shadow-[0_30px_60px_rgba(0,0,0,0.8)]">
                        <div className="flex items-center gap-4 mb-6">
                            <div className="w-2.5 h-2.5 bg-cyber-cyan rounded-full animate-pulse shadow-[0_0_15px_#00ffcc]" />
                            <h1 className="font-black text-xs tracking-[0.3em] uppercase opacity-70">File System Interface</h1>
                        </div>
                        <div className="relative group mb-6 flex items-center">
                            <Search className="absolute left-4 text-white/20 group-focus-within:text-cyber-cyan transition-colors" size={20} />
                            <div className="relative flex items-center w-full">
                                <input 
                                    type="text" placeholder="BUSCAR ARCHIVOS..." value={searchTerm} onChange={handleSearch}
                                    className="bg-white/[0.03] border border-white/10 rounded-2xl py-4 pl-12 pr-10 w-80 text-xs font-bold tracking-widest focus:outline-none focus:border-cyber-cyan/30 focus:bg-white/[0.07] transition-all pointer-events-auto placeholder:text-white/10 uppercase"
                                />
                                <span className="absolute right-4 terminal-prompt pointer-events-none" />
                            </div>
                        </div>
                        <div className="flex gap-6 opacity-40 text-[9px] font-black uppercase tracking-[0.2em]">
                            <div className="flex flex-col"><span className="text-cyber-cyan mb-1">Directorios</span><span className="text-lg text-white">{stats.folders}</span></div>
                            <div className="flex flex-col"><span className="text-cyber-pink mb-1">Nodos_Datos</span><span className="text-lg text-white">{stats.files}</span></div>
                        </div>
                    </div>
                    <button 
                        onClick={async () => {
                            const parent = await window.api.getParentPath(currentPath);
                            if (parent) loadFolder(parent);
                        }}
                        className="bg-white/[0.03] hover:bg-cyber-pink border border-white/10 text-white px-8 py-4 rounded-2xl font-black text-[9px] tracking-[0.2em] uppercase transition-all flex items-center gap-4 w-fit shadow-2xl active:scale-95 hover:border-cyber-pink/50"
                    >
                        <ArrowLeft size={16} /> Subir Directorio
                    </button>
                </div>

                <div className="bg-black/20 backdrop-blur-md p-6 rounded-3xl border border-white/5 text-[9px] font-mono text-white/40 leading-relaxed text-right tracking-[0.15em] uppercase pointer-events-auto">
                    <div className="text-cyber-cyan/60 mb-2 tracking-[0.3em]">— CONTROLES_SISTEMA —</div>
                    RUEDA / FLECHAS : NAVEGAR_Z<br/>
                    CLICK_DER + ARRASTRE : DESPLAZAR_VISTA<br/>
                    CTRL + CLICK_DER : ROTACIÓN_360<br/>
                    CLICK_IZQ : INTERACTUAR_DATOS<br/>
                    <div className="mt-2 opacity-20 italic">v3.1.2_FIX_BUILD</div>
                </div>
            </div>
            {loading && (
                <div className="absolute inset-0 flex flex-col items-center justify-center bg-black/95 backdrop-blur-xl pointer-events-none z-50">
                    <div className="w-16 h-16 border-t-2 border-cyber-cyan rounded-full animate-spin mb-8 shadow-[0_0_30px_rgba(0,255,204,0.3)]" />
                    <div className="text-cyber-cyan font-black text-xs tracking-[1em] uppercase animate-pulse">Initializing Data Stream...</div>
                </div>
            )}
        </div>
    );
};

export default Explorer3D;
