import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { Search, ArrowLeft, ChevronRight, Folder, HardDrive, Home, Loader2 } from 'lucide-react';

// ==========================================
// OPTIMIZACIÓN Y RECURSOS (POOLING)
// ==========================================
const loader = new THREE.TextureLoader();
const folderTexture = loader.load('carp.png');
const wordTex = loader.load('word.png'); 
const excelTex = loader.load('excel.png');
const pptTex = loader.load('pptx.png');
const appTex = loader.load('app.png');

const folderGeo = new THREE.PlaneGeometry(6, 6);
const fileGeo = new THREE.PlaneGeometry(5.5, 6);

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
    sprite.scale.set(11, 2.75, 1);
    sprite.userData = { isLabel: true, texture, material };
    return sprite;
};

const Explorer3D = () => {
    const containerRef = useRef(null);
    const [currentPath, setCurrentPath] = useState('');
    const [loading, setLoading] = useState(true);
    const [searchTerm, setSearchTerm] = useState('');
    const [stats, setStats] = useState({ folders: 0, files: 0 });
    const [navigationRoots, setNavigationRoots] = useState({ quickAccess: [], drives: [] });
    const [expandedPaths, setExpandedPaths] = useState({});
    const [treeChildren, setTreeChildren] = useState({});
    const [treeLoading, setTreeLoading] = useState({});
    const treeChildrenRef = useRef({});
    const loadIdRef = useRef(0);

    const sceneRef = useRef(new THREE.Scene());
    const cameraRef = useRef(new THREE.PerspectiveCamera(75, window.innerWidth / window.innerHeight, 0.1, 3000));
    const rendererRef = useRef(null);
    const objectsRef = useRef([]);
    const stateRef = useRef({
        cameraZ: 30, cameraX: 0, cameraY: 0,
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
        const loadId = ++loadIdRef.current;
        setLoading(true);
        resetCamera();
        const data = await window.api.readDir(path);
        if (loadId !== loadIdRef.current) return;
        setCurrentPath(path);
        setSearchTerm('');
        setStats({
            folders: data.filter(i => i.isDirectory).length,
            files: data.filter(i => !i.isDirectory).length
        });
        create3DObjects(data);
        setLoading(false);
    };

    const resetCamera = () => {
        const state = stateRef.current;
        state.cameraZ = 30;
        state.cameraX = 0;
        state.cameraY = 0;
        state.yaw = 0;
        state.pitch = 0;
        state.isAnimating = false;
        state.targetFolder = null;
        state.hoveredObject = null;
        if (cameraRef.current) {
            cameraRef.current.position.set(0, 0, 30);
            cameraRef.current.rotation.set(0, 0, 0);
        }
    };

    const toggleTree = async (folderPath) => {
        if (expandedPaths[folderPath]) {
            setExpandedPaths(previous => ({ ...previous, [folderPath]: false }));
            return;
        }
        setExpandedPaths(previous => ({ ...previous, [folderPath]: true }));
        if (treeChildrenRef.current[folderPath]) return;
        setTreeLoading(previous => ({ ...previous, [folderPath]: true }));
        const children = (await window.api.readDir(folderPath))
            .filter(item => item.isDirectory)
            .sort((a, b) => a.name.localeCompare(b.name, 'es'));
        treeChildrenRef.current[folderPath] = children;
        setTreeChildren(previous => ({ ...previous, [folderPath]: children }));
        setTreeLoading(previous => ({ ...previous, [folderPath]: false }));
    };

    const renderTreeNode = (item, depth = 0, kind = 'folder') => {
        const expanded = !!expandedPaths[item.path];
        const children = treeChildren[item.path] || [];
        const Icon = kind === 'drive' ? HardDrive : kind === 'home' ? Home : Folder;
        return (
            <React.Fragment key={`${kind}-${item.path}`}>
                <div className={`tree-node ${currentPath === item.path ? 'tree-node-active' : ''}`} style={{ paddingLeft: `${10 + depth * 16}px` }}>
                    <button className="tree-expand" onClick={() => toggleTree(item.path)} aria-label={`${expanded ? 'Contraer' : 'Expandir'} ${item.name}`} title={expanded ? 'Contraer' : 'Expandir'}>
                        {treeLoading[item.path] ? <Loader2 size={13} className="animate-spin" /> : <ChevronRight size={14} className={expanded ? 'tree-chevron-open' : ''} />}
                    </button>
                    <button className="tree-link" onClick={() => loadFolder(item.path)} title={item.path}>
                        <Icon size={16} className="tree-icon" />
                        <span>{item.name}</span>
                    </button>
                </div>
                {expanded && children.map(child => renderTreeNode(child, depth + 1))}
            </React.Fragment>
        );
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
            const columns = containerRef.current?.clientWidth < 1050 ? 3 : 5;
            const column = (index % columns) - Math.floor(columns / 2);
            const x = column * 17;
            const z = Math.floor(index / columns) * 20;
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
            label.position.set(0, -5, 0.2);
            mesh.add(label);
            sceneRef.current.add(mesh);
            objectsRef.current.push(mesh);
        });
    };

    useEffect(() => {
        let active = true;
        let animationFrame;
        const renderer = new THREE.WebGLRenderer({ antialias: true, powerPreference: "high-performance" });
        renderer.setSize(containerRef.current.clientWidth, containerRef.current.clientHeight);
        renderer.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
        renderer.setClearColor(0x000000, 1);
        sceneRef.current.background = new THREE.Color(0x000000);
        renderer.domElement.style.position = 'absolute';
        renderer.domElement.style.top = '0';
        renderer.domElement.style.left = '0';
        containerRef.current.appendChild(renderer.domElement);
        rendererRef.current = renderer;

        cameraRef.current.fov = 65;
        cameraRef.current.aspect = containerRef.current.clientWidth / containerRef.current.clientHeight;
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
            const rect = renderer.domElement.getBoundingClientRect();
            const insideCanvas = e.clientX >= rect.left && e.clientX <= rect.right && e.clientY >= rect.top && e.clientY <= rect.bottom;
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
            if (!insideCanvas) {
                if (state.hoveredObject) resetHover(state.hoveredObject);
                state.hoveredObject = null;
                state.mouseMove = { x: 0, y: 0 };
                return;
            }
            state.mouseMove = { x: ((e.clientX - rect.left) / rect.width - 0.5) * 6, y: ((e.clientY - rect.top) / rect.height - 0.5) * 3 };
            if (now - state.lastRaycast > 50) {
                state.lastRaycast = now;
                mouse.x = ((e.clientX - rect.left) / rect.width) * 2 - 1;
                mouse.y = -((e.clientY - rect.top) / rect.height) * 2 + 1;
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
            obj.scale.set(1.12, 1.12, 1.12);
            const label = obj.children.find(c => c.userData?.isLabel);
            if (label) label.scale.set(12, 3, 1);
        };
        const resetHover = (obj) => {
            obj.scale.set(1, 1, 1);
            const label = obj.children.find(c => c.userData?.isLabel);
            if (label) label.scale.set(11, 2.75, 1);
        };
        const onWheel = (e) => { if (!stateRef.current.isAnimating) stateRef.current.cameraZ += e.deltaY * 0.05; };
        const handleResize = () => { renderer.setSize(containerRef.current.clientWidth, containerRef.current.clientHeight); cameraRef.current.aspect = containerRef.current.clientWidth / containerRef.current.clientHeight; cameraRef.current.updateProjectionMatrix(); };
        const onMouseDown = (e) => { if (e.button === 2 && renderer.domElement.contains(e.target)) { stateRef.current.isRightMouseDown = true; stateRef.current.lastMousePos = { x: e.clientX, y: e.clientY }; } };
        const onMouseUp = (e) => { if (e.button === 2) stateRef.current.isRightMouseDown = false; };
        const onContextMenu = (e) => { if (renderer.domElement.contains(e.target)) e.preventDefault(); };
        const onKeyDown = (e) => stateRef.current.keys[e.key] = true;
        const onKeyUp = (e) => stateRef.current.keys[e.key] = false;

        window.addEventListener('resize', handleResize);
        window.addEventListener('mousedown', onMouseDown);
        window.addEventListener('mouseup', onMouseUp);
        window.addEventListener('contextmenu', onContextMenu);
        renderer.domElement.addEventListener('wheel', onWheel);
        window.addEventListener('mousemove', onMouseMove);
        window.addEventListener('keydown', onKeyDown);
        window.addEventListener('keyup', onKeyUp);

        const animate = () => {
            animationFrame = requestAnimationFrame(animate);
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
        window.api.getNavigationRoots().then(roots => { if (active) setNavigationRoots(roots); });
        window.api.getHomePath().then(home => { if (active) loadFolder(home); });
        return () => {
            active = false;
            loadIdRef.current += 1;
            cancelAnimationFrame(animationFrame);
            window.removeEventListener('resize', handleResize);
            window.removeEventListener('mousedown', onMouseDown);
            window.removeEventListener('mouseup', onMouseUp);
            window.removeEventListener('contextmenu', onContextMenu);
            renderer.domElement.removeEventListener('wheel', onWheel);
            window.removeEventListener('mousemove', onMouseMove);
            window.removeEventListener('keydown', onKeyDown);
            window.removeEventListener('keyup', onKeyUp);
            clearScene();
            renderer.dispose();
            renderer.domElement.remove();
        };
    }, []);

    const handleSearch = (e) => {
        const query = e.target.value.toLowerCase();
        setSearchTerm(query);
        if (!query) return;
        const found = objectsRef.current.find(obj => obj.userData?.name?.toLowerCase().includes(query));
        if (found) {
            const state = stateRef.current;
            state.isAnimating = true; state.isSearchJump = true; state.targetFolder = null; state.targetZ = found.position.z + 10; state.targetX = found.position.x;
        }
    };

    const handleMouseClick = (event) => {
        if (stateRef.current.isAnimating || stateRef.current.isRightMouseDown) return;
        const rect = rendererRef.current.domElement.getBoundingClientRect();
        const raycaster = new THREE.Raycaster();
        const mouse = new THREE.Vector2(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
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
        <div className="explorer-shell text-white font-sans selection:bg-cyber-cyan selection:text-black">
            <aside className="explorer-sidebar">
                <div className="sidebar-heading"><Folder size={19} /> Explorador 3D</div>
                <div className="sidebar-section-label">Acceso rápido</div>
                {navigationRoots.quickAccess.map(item => renderTreeNode(item, 0, item.name === 'Inicio' ? 'home' : 'folder'))}
                <div className="sidebar-section-label sidebar-section-divider">Este equipo</div>
                {navigationRoots.drives.map(item => renderTreeNode(item, 0, 'drive'))}
            </aside>
            <main className="explorer-main">
                <div ref={containerRef} onClick={handleMouseClick} className="scene-container cursor-crosshair" />
                <header className="explorer-toolbar">
                    <button
                        onClick={async () => {
                            const parent = await window.api.getParentPath(currentPath);
                            if (parent) loadFolder(parent);
                        }}
                        className="toolbar-back" title="Subir directorio" aria-label="Subir directorio"
                    ><ArrowLeft size={18} /></button>
                    <div className="toolbar-location" title={currentPath}>{currentPath || 'Cargando...'}</div>
                    <div className="toolbar-search">
                        <Search size={17} />
                        <input type="text" placeholder="Buscar en esta carpeta" value={searchTerm} onChange={handleSearch} />
                    </div>
                </header>
                <div className="scene-stats">{stats.folders} carpetas · {stats.files} archivos</div>
                <div className="scene-controls">Rueda o flechas: avanzar · Clic derecho: mover vista · Ctrl + clic derecho: girar</div>
                {loading && (
                    <div className="scene-loading">
                        <Loader2 size={32} className="animate-spin text-cyber-cyan" />
                        <span>Cargando carpeta...</span>
                    </div>
                )}
            </main>
        </div>
    );
};

export default Explorer3D;
