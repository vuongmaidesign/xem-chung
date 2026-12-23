import React, { useEffect, useRef, useState } from 'react';
import * as THREE from 'three';
import { CSS3DRenderer, CSS3DObject } from 'three/examples/jsm/renderers/CSS3DRenderer.js';
import { createCinemaModels } from '../scene/cinemaModels';
import { updateGifCharacters } from '../scene/gifCharacters';

export default function Cinema3DScene({
  video,
  playback,
  volume = 100,
  isMuted = false,
  onSyncAction,
  onVideoEnded,
  canControl = false,
  seats = [],
  users = [],
  currentUserId,
  onSelectSeat,
  isStandingOnStage = false,
  myProfile,
  onCharacterError,
}) {
  const containerRef = useRef(null);
  const playerRef = useRef(null);
  const isSyncingRef = useRef(false);
  const suppressSyncUntilRef = useRef(0);
  const currentVideoIdRef = useRef(null);
  const [isPlayerReady, setIsPlayerReady] = useState(false);
  const latestRef = useRef(null);
  latestRef.current = { video, playback, volume, isMuted, onSyncAction, onVideoEnded, canControl,
    currentUserId, myProfile, onCharacterError };

  // Refs để cập nhật động khi users hoặc seats thay đổi mà không re-render Three.js canvas
  const updateAudienceRef = useRef(null);
  const onSelectSeatRef = useRef(onSelectSeat);
  onSelectSeatRef.current = onSelectSeat;

  useEffect(() => {
    const container = containerRef.current;
    if (!container) return;

    // SCENES: Scene WebGL & Scene CSS3D
    const sceneGL = new THREE.Scene();
    sceneGL.background = null; // Trong suốt để thấy YouTube bên dưới
    sceneGL.fog = new THREE.FogExp2(0x111212, 0.0045);

    const sceneCSS = new THREE.Scene();

    // CAMERA CHÍNH XÁC 100% CỦA CHOIGIVUI.COM:
    // fov: 48, aspect, near: 0.1, far: 150
    // position: (8, 14.4, 29) nhìn về (0, 5, -3)
    const camera = new THREE.PerspectiveCamera(
      48,
      container.clientWidth / container.clientHeight,
      0.1,
      150
    );
    camera.position.set(8, 14.4, 29);
    camera.lookAt(0, 5, -3);

    // 1. RENDERER CSS3D (Layer dưới chứa YouTube iframe 3D)
    const rendererCSS = new CSS3DRenderer();
    rendererCSS.setSize(container.clientWidth, container.clientHeight);
    rendererCSS.domElement.style.position = 'absolute';
    rendererCSS.domElement.style.top = '0';
    rendererCSS.domElement.style.left = '0';
    rendererCSS.domElement.style.width = '100%';
    rendererCSS.domElement.style.height = '100%';
    rendererCSS.domElement.style.zIndex = '1';
    rendererCSS.domElement.style.pointerEvents = 'auto';
    container.appendChild(rendererCSS.domElement);

    // 2. RENDERER WebGL (Layer trên, alpha: true, clearColor 0 alpha)
    const rendererGL = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
    rendererGL.setSize(container.clientWidth, container.clientHeight);
    rendererGL.setPixelRatio(Math.min(window.devicePixelRatio, 1.5));
    rendererGL.setClearColor(0x000000, 0); // Độ trong suốt 100%
    rendererGL.toneMapping = THREE.ACESFilmicToneMapping;
    rendererGL.toneMappingExposure = 1.18;
    rendererGL.domElement.style.position = 'absolute';
    rendererGL.domElement.style.top = '0';
    rendererGL.domElement.style.left = '0';
    rendererGL.domElement.style.width = '100%';
    rendererGL.domElement.style.height = '100%';
    rendererGL.domElement.style.zIndex = '2';
    rendererGL.domElement.style.pointerEvents = 'none';
    container.appendChild(rendererGL.domElement);

    // HỆ THỐNG ÁNH SÁNG CHÍNH XÁC CỦA CHOIGIVUI.COM
    const ambientLight = new THREE.AmbientLight(0xd6dfcc, 2.65);
    sceneGL.add(ambientLight);

    const screenLight = new THREE.PointLight(0xb9d368, 150, 55, 1.5);
    screenLight.position.set(0, 8, -7);
    sceneGL.add(screenLight);

    const ceilingLight = new THREE.PointLight(0xf3b3bc, 80, 40, 1.7);
    ceilingLight.position.set(0, 15, 9);
    sceneGL.add(ceilingLight);

    const wallLight1 = new THREE.PointLight(0xaa00aa, 45, 1.25);
    wallLight1.position.set(-10, 9, 1);
    sceneGL.add(wallLight1);

    const wallLight2 = new THREE.PointLight(0xc5a7ff, 45, 1.25);
    wallLight2.position.set(10, 9, 3);
    sceneGL.add(wallLight2);

    const wallLight3 = new THREE.PointLight(0xffaa5d, 40, 1.25);
    wallLight3.position.set(0, 14, 9);
    sceneGL.add(wallLight3);

    // Helper tạo vật liệu & hình khối
    const materialCache = new Map();
    const getMat = (color, roughness = 0.8, metalness = 0) => {
      const key = `${color}_${roughness}_${metalness}`;
      if (!materialCache.has(key)) {
        materialCache.set(key, new THREE.MeshStandardMaterial({ color, roughness, metalness }));
      }
      return materialCache.get(key);
    };
    const getBasicMat = (color) => new THREE.MeshBasicMaterial({ color });

    const boxGeo = new THREE.BoxGeometry(1, 1, 1);
    const createBox = (parent, x, y, z, sx, sy, sz, mat) => {
      const mesh = new THREE.Mesh(boxGeo, mat);
      mesh.position.set(x, y, z);
      mesh.scale.set(sx, sy, sz);
      parent.add(mesh);
      return mesh;
    };

    // 1. SÀN RẠP PHIM
    createBox(sceneGL, 0, -0.35, 7.5, 30, 0.6, 34, getMat('#252321'));

    // 2. 10 HÀNG BẬC THANG DỐC CỦA RẠP CHIẾU
    for (let e = 0; e < 10; e++) {
      createBox(sceneGL, 0, e * 0.34 - 0.12, -1 + e * 2, 27, 0.24, 2, getMat(e % 2 ? '#31282a' : '#2c2527'));
      for (const t of [-8.8, -4.7, 1.15, 6.75]) {
        createBox(sceneGL, t, e * 0.34 + 0.025, -1 + e * 2, 0.045, 0.035, 1.65, getBasicMat('#c28c58'));
      }
    }
    createBox(sceneGL, 0, 2.94, 19.45, 27, 0.24, 2.9, getMat('#2c2527'));

    // 3. BỤC SÂN KHẤU (STAGE)
    createBox(sceneGL, 0, 0.1, -7, 29, 0.4, 6, getMat('#282727'));
    createBox(sceneGL, 0, 0.34, -6, 25, 0.05, 0.06, getBasicMat('#b0804f'));

    // 4. TƯỜNG SAU (FRONT WALL) - Cắt rỗng rộng rãi để không che bất kỳ pixel nào của màn hình
    // Màn hình ở: [-10.8, 10.8] x [1.925, 14.075] -> Ô trống: [-11.2, 11.2] x [1.6, 14.4]
    createBox(sceneGL, 0, 16.2, -12, 30, 3.6, 0.5, getMat('#191b1b'));       // Tường trên
    createBox(sceneGL, 0, 0.8, -12, 30, 1.6, 0.5, getMat('#191b1b'));        // Tường dưới chân bục
    createBox(sceneGL, -13.1, 8.0, -12, 3.8, 12.8, 0.5, getMat('#191b1b'));   // Tường bên trái
    createBox(sceneGL, 13.1, 8.0, -12, 3.8, 12.8, 0.5, getMat('#191b1b'));    // Tường bên phải

    // 5. HAI BỨC TƯỜNG BÊN TRÁI VÀ PHẢI VỚI ĐÈN RỌI VÀ SỌC LED
    for (const e of [-15, 15]) {
      createBox(sceneGL, e, 8, 5, 0.35, 18, 35, getMat('#212324'));
      for (let t = -8; t < 24; t += 3.5) {
        createBox(sceneGL, e < 0 ? e + 0.21 : e - 0.21, 7.5, t, 0.12, 10, 2.5, getMat('#2b2d2c'));
        createBox(sceneGL, e < 0 ? e + 0.3 : e - 0.3, 8, t + 1.6, 0.06, 9, 0.04, getBasicMat('#a97a51'));

        const spotLight = new THREE.SpotLight(0xffdf88, 1.2, 16, Math.PI / 6, 0.5);
        spotLight.position.set(e < 0 ? e + 0.8 : e - 0.8, 12, t + 1.6);
        spotLight.target.position.set(e < 0 ? e + 4 : e - 4, 0, t + 1.6);
        sceneGL.add(spotLight);
        sceneGL.add(spotLight.target);
      }
    }

    // 6. HAI DÀN LOA CÂY THÙNG ĐỨNG 2 BÊN MÀN HÌNH (SOUND TOWERS)
    const speakerCylinderGeo = new THREE.CylinderGeometry(0.61, 0.61, 0.09, 32);
    for (const e of [-1, 1]) {
      const t = e * 12.7;
      createBox(sceneGL, t, 4.3, -9, 2, 7.8, 1.5, getMat('#101212', 0.8, 0.2));
      for (const y of [1.65, 3.75, 5.85]) {
        const cone = new THREE.Mesh(speakerCylinderGeo, getMat('#434644', 0.6, 0.5));
        cone.rotation.x = Math.PI / 2;
        cone.position.set(t, y, -8.21);
        sceneGL.add(cone);
      }
    }

    // 7. KHUNG VIỀN MÀN HÌNH CHIẾU CHUẨN KÍCH THƯỚC (Ô mở rộng, tuyệt đối không đè cắt video)
    // Màn hình 16:9 ở giữa: Rộng 21.6, Cao 12.15, Tâm (0, 8.0, -10.45)
    // Viền trong màu xanh cốm matcha (#8ea862)
    createBox(sceneGL, 0, 14.18, -10.46, 21.96, 0.18, 0.02, getBasicMat('#8ea862')); // Cạnh trên
    createBox(sceneGL, 0, 1.82, -10.46, 21.96, 0.18, 0.02, getBasicMat('#8ea862'));  // Cạnh dưới
    createBox(sceneGL, -10.89, 8.0, -10.46, 0.18, 12.54, 0.02, getBasicMat('#8ea862')); // Cạnh trái
    createBox(sceneGL, 10.89, 8.0, -10.46, 0.18, 12.54, 0.02, getBasicMat('#8ea862'));  // Cạnh phải

    // Viền ngoài màu đen đậm rạp chiếu (#0a0c0c)
    createBox(sceneGL, 0, 14.47, -10.48, 22.76, 0.4, 0.04, getMat('#0a0c0c'));
    createBox(sceneGL, 0, 1.53, -10.48, 22.76, 0.4, 0.04, getMat('#0a0c0c'));
    createBox(sceneGL, -11.18, 8.0, -10.48, 0.4, 13.34, 0.04, getMat('#0a0c0c'));
    createBox(sceneGL, 11.18, 8.0, -10.48, 0.4, 13.34, 0.04, getMat('#0a0c0c'));

    // Bảng chữ nổi 8 6   C I N E M A (Đặt ở vách bục sân khấu, hoàn toàn dưới chân màn hình)
    const labelCanvas = document.createElement('canvas');
    labelCanvas.width = 512;
    labelCanvas.height = 128;
    const lctx = labelCanvas.getContext('2d');
    lctx.fillStyle = '#252726';
    lctx.fillRect(0, 0, 512, 128);
    lctx.fillStyle = '#d6e4c2';
    lctx.font = '700 48px Arial';
    lctx.textAlign = 'center';
    lctx.textBaseline = 'middle';
    lctx.fillText('8 6   C I N E M A', 256, 64);
    const labelTex = new THREE.CanvasTexture(labelCanvas);
    const labelMesh = new THREE.Mesh(new THREE.PlaneGeometry(2.8, 0.55), new THREE.MeshBasicMaterial({ map: labelTex }));
    labelMesh.position.set(0, 0.85, -9.9);
    sceneGL.add(labelMesh);

    // =================================================================
    // 8. MÀN HÌNH YOUTUBE 3D (CSS3DOBJECT) CHUẨN TỶ LỆ 16:9
    // =================================================================
    const screenWidth = 1280;
    const screenHeight = 720;
    const screenScale = 21.6 / 1280; // Chiều rộng 21.6, Chiều cao đúng 12.15 chuẩn 16:9

    const iframeDiv = document.createElement('div');
    iframeDiv.style.width = `${screenWidth}px`;
    iframeDiv.style.height = `${screenHeight}px`;
    iframeDiv.style.background = '#000000';
    iframeDiv.style.overflow = 'hidden';
    // Màn hình rạp chiếu phim chuẩn: Khán giả không click pause làm đứng phim của cả rạp
    iframeDiv.style.pointerEvents = 'none';
    iframeDiv.innerHTML = '<div id="yt-exact-screen" style="width: 100%; height: 100%;"></div>';

    const cssScreen = new CSS3DObject(iframeDiv);
    cssScreen.position.set(0, 8.0, -10.45);
    cssScreen.scale.set(screenScale, screenScale, screenScale);
    sceneCSS.add(cssScreen);

    // 9. QUẢ CẦU DISCO TRÊN TRẦN
    const discoMesh = new THREE.Mesh(new THREE.SphereGeometry(0.7, 24, 24), getMat('#ffffff', 0.1, 0.9));
    discoMesh.position.set(0, 15.6, -0.5);
    sceneGL.add(discoMesh);
    createBox(sceneGL, 0, 17, -0.5, 0.045, 2.1, 0.045, getMat('#6e736f', 0.2, 0.9));

    // =================================================================
    // 10. 100 ghế hướng về màn chiếu (-Z), chừa lối đi giữa hai dãy.
    // =================================================================
    const models = createCinemaModels({
      getMat,
      createNameTagTexture: (name, isMe) => createNameTagTexture(name, isMe),
      onCharacterError: message => latestRef.current.onCharacterError?.(message),
    });
    const seatMap = new Map();
    const seatPlacements = [];

    for (let r = 0; r < 10; r++) {
      const rowLetter = String.fromCharCode(65 + r); // A đến J
      const z = -1 + r * 2.0;
      const y = r * 0.34;

      for (let c = 0; c < 10; c++) {
        const seatNum = c + 1;
        const seatId = `${rowLetter}${seatNum}`;

        // Chia làm 2 dãy, chừa lối đi có đèn LED ở giữa
        let x = (c - 4.5) * 1.5;
        if (c >= 5) x += 0.8;
        else x -= 0.8;

        const isVip = (r === 0 && (c === 4 || c === 5));

        seatPlacements.push({ id: seatId, isVip, x, y, z });

        seatMap.set(seatId, { id: seatId, x, y, z, isVip, row: rowLetter, number: seatNum });
      }
    }
    const seatObjects = models.createSeatBatch(seatPlacements);
    sceneGL.add(seatObjects);

    // =================================================================
    // 11. Nhân vật có khớp vai, khuỷu tay, hông và đầu gối.
    // =================================================================
    const audienceGroup = new THREE.Group();
    sceneGL.add(audienceGroup);

    // Lưu trữ vị trí thực tế và animation của từng user
    const charactersMap = new Map(); // userId -> { group, armL, armR, legL, legR, isSeated, isStage, isWalking, waypoints, ... }
    const activeStageGuys = [];

    // Helper tạo Texture Name Tag gắn sau lưng áo (Chuẩn 100% choigivui.com!)
    const createNameTagTexture = (name, isMe = false) => {
      const c = document.createElement('canvas');
      c.width = 256;
      c.height = 72;
      const ctx = c.getContext('2d');

      // Nền badge
      ctx.fillStyle = isMe ? '#d8ef82' : '#d2dacb';
      ctx.beginPath();
      ctx.roundRect(6, 6, 244, 60, 14);
      ctx.fill();

      // Viền badge
      ctx.strokeStyle = isMe ? '#ffffff' : '#a6b89e';
      ctx.lineWidth = isMe ? 6 : 4;
      ctx.stroke();

      // Chữ tên
      ctx.fillStyle = '#1e241c';
      ctx.font = 'bold 26px sans-serif';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(name.slice(0, 12), 128, 38);

      return new THREE.CanvasTexture(c);
    };

    const createCharacter = models.createCharacter;

    // Hàm render động: Khán giả di chuyển, đi lại và ngồi ghế mượt mà!
    const updateAudience = (userList, seatList, stageStatus) => {
      let currentAudience = Array.isArray(userList) && userList.length > 0 ? [...userList] : [];
      if (currentAudience.length === 0) {
        currentAudience = [
          {
            id: latestRef.current.currentUserId || 'me',
            nickname: latestRef.current.myProfile?.nickname || 'Bạn',
            color: latestRef.current.myProfile?.color || '#93c5fd',
            avatar: latestRef.current.myProfile?.avatar || '🍿',
            seatId: 'A5',
            isStage: stageStatus,
          },
        ];
      }

      const activeUserIds = new Set(currentAudience.map(u => u.id));

      // Xoá những nhân vật đã rời rạp
      for (const [uid, char] of charactersMap.entries()) {
        if (!activeUserIds.has(uid)) {
          audienceGroup.remove(char.group);
          char.dispose();
          charactersMap.delete(uid);
        }
      }

      activeStageGuys.length = 0;

      // Tính vị trí sân khấu
      const stageUsers = currentAudience.filter(u => (u.id === latestRef.current.currentUserId && stageStatus) || Boolean(u.isStage));
      const nStage = stageUsers.length;

      // Cập nhật hoặc tạo mới nhân vật cho từng user
      currentAudience.forEach((u) => {
        const isMe = (u.id === latestRef.current.currentUserId || u.id === 'me');
        const onStage = isMe ? stageStatus : Boolean(u.isStage);

        let targetX = 0, targetY = 0, targetZ = 0;
        let isSeated = false;

        if (onStage) {
          const idx = stageUsers.findIndex(s => s.id === u.id);
          if (nStage === 1) targetX = 0;
          else if (nStage === 2) targetX = idx === 0 ? -1.8 : 1.8;
          else if (nStage === 3) targetX = (idx - 1) * 2.8;
          else targetX = (idx - (nStage - 1) / 2) * 2.2;
          targetY = 0.30;
          targetZ = -6.5;
        } else {
          isSeated = true;
          let seatPos = u.seatId ? seatMap.get(u.seatId) : null;
          if (!seatPos) seatPos = seatMap.get('A5') || { x: 0, y: 0, z: 0 };
          targetX = seatPos.x;
          targetY = seatPos.y;
          targetZ = seatPos.z;
        }

        let char = charactersMap.get(u.id);
        const displayName = isMe ? `${u.nickname || 'Bạn'} (Bạn)` : (u.nickname || 'Khán giả');
        const targetPose = onStage ? 'stage' : (isSeated ? 'seated' : 'walking');

        if (!char) {
          // Tạo nhân vật mới
          char = createCharacter({
            color: u.color || '#93c5fd',
            name: displayName,
            isMe,
            isStage: onStage,
            isSeated,
            characterId: u.characterId,
          });

          char.group.position.set(targetX, targetY, targetZ);
          audienceGroup.add(char.group);
          charactersMap.set(u.id, char);
        } else {
          char.updateAppearance({ color: u.color || '#93c5fd', name: displayName, isMe, characterId: u.characterId });
          const alreadyWalkingThere = char.isWalking && char.targetPose === targetPose &&
            Math.hypot(targetX - char.targetPos.x, targetZ - char.targetPos.z) < 0.1;
          if (!alreadyWalkingThere) {
            const distance = Math.hypot(targetX - char.group.position.x, targetZ - char.group.position.z);
            if (distance > 0.4) {
              const start = char.group.position.clone();
              // Step into the space in front of the row, then use the center aisle.
              // Crossing sideways at the seat center would walk through backrests.
              const exitZ = char.pose === 'seated' ? start.z - 0.90 : char.pose === 'stage' ? -4.4 : start.z;
              const entryZ = onStage ? -4.4 : targetZ - 0.90;
              char.waypoints = [start,
                new THREE.Vector3(start.x, start.y, exitZ),
                new THREE.Vector3(0, start.y, exitZ),
                new THREE.Vector3(0, targetY, entryZ),
                new THREE.Vector3(targetX, targetY, entryZ),
                new THREE.Vector3(targetX, targetY, targetZ)];
              char.pathLengths = [0];
              for (let index = 1; index < char.waypoints.length; index++) {
                char.pathLengths.push(char.pathLengths[index - 1] + char.waypoints[index].distanceTo(char.waypoints[index - 1]));
              }
              char.pathLength = char.pathLengths.at(-1);
              char.isWalking = true;
              char.walkStartTime = performance.now();
              char.walkDuration = Math.min(6500, Math.max(900, char.pathLength * 140));
              char.targetPos = { x: targetX, y: targetY, z: targetZ };
              char.targetPose = targetPose;
              char.setPose('walking');
            } else {
              char.isWalking = false;
              char.group.position.set(targetX, targetY, targetZ);
              char.setPose(targetPose);
            }
          }
        }

        if (onStage) {
          activeStageGuys.push(char);
        }
      });
    };

    updateAudienceRef.current = updateAudience;
    updateAudience(users, seats, isStandingOnStage);

    // =================================================================
    // 12. RAYCASTING: CLICK VÀO GHẾ ĐỂ ĐỔI CHỖ NGỒI
    // =================================================================
    const raycaster = new THREE.Raycaster();
    const mouse = new THREE.Vector2();

    const onPointerDown = (event) => {
      if (event.button !== 0) return; // Chỉ chuột trái
      const rect = rendererGL.domElement.getBoundingClientRect();
      mouse.x = ((event.clientX - rect.left) / rect.width) * 2 - 1;
      mouse.y = -((event.clientY - rect.top) / rect.height) * 2 + 1;

      raycaster.setFromCamera(mouse, camera);
      const hits = raycaster.intersectObjects(seatObjects.children);
      if (hits.length > 0) {
        const hitSeatId = hits[0].object.userData.seatIds?.[hits[0].instanceId];
        if (hitSeatId && onSelectSeatRef.current) {
          onSelectSeatRef.current(hitSeatId);
        }
      }
    };
    container.addEventListener('pointerdown', onPointerDown);

    // =================================================================
    // KHỞI TẠO YOUTUBE PLAYER TRONG CSS3D SCREEN
    // =================================================================
    let checkInterval = setInterval(() => {
      if (window.YT && window.YT.Player && latestRef.current.video?.id && document.getElementById('yt-exact-screen')) {
        clearInterval(checkInterval);
        checkInterval = null;

        playerRef.current = new window.YT.Player('yt-exact-screen', {
          height: '100%',
          width: '100%',
          videoId: latestRef.current.video?.id,
          playerVars: {
            autoplay: 0,
            controls: 0, // TẮT HẲN DẤU PAUSE VÀ THANH PROGRESS BAR CỦA YOUTUBE
            disablekb: 1,
            fs: 0,
            modestbranding: 1,
            rel: 0,
            iv_load_policy: 3,
            playsinline: 1,
            origin: window.location.origin,
          },
          events: {
            onReady: (event) => {
              const latest = latestRef.current;
              event.target.setVolume(latest.volume);
              if (latest.isMuted) event.target.mute();
              setIsPlayerReady(true);
            },
            onStateChange: (event) => {
              const latest = latestRef.current;
              if (!latest.canControl) return;
              if (event.data === window.YT.PlayerState.ENDED) {
                latest.onVideoEnded?.();
                return;
              }
              if (isSyncingRef.current || Date.now() < suppressSyncUntilRef.current) return;
              if (event.data === window.YT.PlayerState.PLAYING) {
                latest.onSyncAction?.('play', event.target.getCurrentTime());
              } else if (event.data === window.YT.PlayerState.PAUSED) {
                latest.onSyncAction?.('pause', event.target.getCurrentTime());
              }
            },
          },
        });
      }
    }, 300);

    // ANIMATION RENDER LOOP (Đồng bộ CSS3D & WebGL, Walking & Cheering Animations)
    let animationFrameId;
    const clock = new THREE.Clock();

    const animate = () => {
      animationFrameId = requestAnimationFrame(animate);
      const elapsed = clock.getElapsedTime();
      const now = performance.now();
      updateGifCharacters(Date.now());

      discoMesh.rotation.y += 0.005;

      // 1. ANIMATION NGƯỜI ĐI BỘ (WALKING ANIMATION)
      for (const char of charactersMap.values()) {
        if (char.isWalking) {
          const progress = Math.min(1, (now - char.walkStartTime) / char.walkDuration);

          const travelled = progress * char.pathLength;
          let segment = 1;
          while (segment < char.pathLengths.length - 1 && travelled > char.pathLengths[segment]) segment++;
          const from = char.waypoints[segment - 1];
          const to = char.waypoints[segment];
          const length = char.pathLengths[segment] - char.pathLengths[segment - 1];
          const portion = length > 0 ? (travelled - char.pathLengths[segment - 1]) / length : 1;
          char.group.position.lerpVectors(from, to, portion);
          const z = char.group.position.z;
          char.group.position.y = z < -4 ? 0.30 : z < -2 ? 0 : Math.min(9, Math.max(0, Math.floor((z + 2) / 2))) * 0.34;
          const dirX = to.x - from.x;
          const dirZ = to.z - from.z;
          if (Math.hypot(dirX, dirZ) > 0.05) {
            char.group.rotation.y = Math.atan2(-dirX, -dirZ);
          }

          // Vung 2 chân & 2 tay so le nhịp nhàng
          const walkCycle = (now - char.walkStartTime) * 0.014;
          char.legL.rotation.x = Math.sin(walkCycle) * 0.65;
          char.legR.rotation.x = -Math.sin(walkCycle) * 0.65;
          char.armL.rotation.x = -Math.sin(walkCycle) * 0.5;
          char.armR.rotation.x = Math.sin(walkCycle) * 0.5;
          char.body.position.y = char.hipHeight + Math.abs(Math.sin(walkCycle * 2)) * 0.035;

          if (progress >= 1) {
            char.isWalking = false;
            char.group.position.set(char.targetPos.x, char.targetPos.y, char.targetPos.z);
            char.setPose(char.targetPose);
          }
        }
      }

      // 2. ANIMATION NGƯỜI TRÊN SÂN KHẤU (CHEERING & DANCING \o/)
      activeStageGuys.forEach((guy, idx) => {
        if (!guy.isWalking) {
          if (guy.isMeme) { guy.group.position.y = 0.30; return; }
          // Giơ 2 tay quẩy lắc lư theo điệu nhạc
          guy.armL.rotation.z = -Math.PI * 0.76 + Math.sin(elapsed * 4 + idx) * 0.16;
          guy.armR.rotation.z = Math.PI * 0.76 - Math.sin(elapsed * 4 + idx) * 0.16;
          guy.armL.rotation.x = Math.cos(elapsed * 3 + idx) * 0.18;
          guy.armR.rotation.x = Math.cos(elapsed * 3 + idx) * 0.18;
          guy.group.position.y = 0.30 + Math.abs(Math.sin(elapsed * 4 + idx)) * 0.035;
          guy.body.rotation.y = Math.sin(elapsed * 2.5 + idx) * 0.1;
        }
      });

      rendererCSS.render(sceneCSS, camera);
      rendererGL.render(sceneGL, camera);
    };
    animate();

    const handleResize = () => {
      if (!container) return;
      camera.aspect = container.clientWidth / container.clientHeight;
      camera.updateProjectionMatrix();
      rendererCSS.setSize(container.clientWidth, container.clientHeight);
      rendererGL.setSize(container.clientWidth, container.clientHeight);
    };
    window.addEventListener('resize', handleResize);

    return () => {
      window.removeEventListener('resize', handleResize);
      container.removeEventListener('pointerdown', onPointerDown);
      if (checkInterval) clearInterval(checkInterval);
      cancelAnimationFrame(animationFrameId);
      if (playerRef.current) {
        try { playerRef.current.destroy(); } catch (e) {}
        playerRef.current = null;
      }
      if (rendererCSS.domElement && container.contains(rendererCSS.domElement)) {
        container.removeChild(rendererCSS.domElement);
      }
      if (rendererGL.domElement && container.contains(rendererGL.domElement)) {
        container.removeChild(rendererGL.domElement);
      }
      models.dispose();
      rendererGL.dispose();
    };
  }, []);

  // Cập nhật động danh sách người ngồi khi users / seats / stage thay đổi
  useEffect(() => {
    if (updateAudienceRef.current) {
      updateAudienceRef.current(users, seats, isStandingOnStage);
    }
  }, [users, seats, isStandingOnStage, currentUserId, myProfile]);

  // Apply the latest room snapshot after the IFrame API is ready as well as on
  // subsequent updates. An early room response must not be lost while YT loads.
  useEffect(() => {
    const player = playerRef.current;
    if (!isPlayerReady || !player || !video?.id) return;
    isSyncingRef.current = true;
    const changedVideo = currentVideoIdRef.current !== video.id;
    const time = playback?.currentTime || 0;
    if (changedVideo) {
      currentVideoIdRef.current = video.id;
      suppressSyncUntilRef.current = Date.now() + 800;
      if (playback?.isPlaying) player.loadVideoById({ videoId: video.id, startSeconds: time });
      else player.cueVideoById({ videoId: video.id, startSeconds: time });
    } else {
      const localTime = player.getCurrentTime?.() || 0;
      if (Math.abs(localTime - time) > 2.5 || (time === 0 && localTime > 0.5)) {
        player.seekTo(time, true);
      }
      const state = player.getPlayerState?.();
      if (playback?.isPlaying && state !== 1 && state !== 3) player.playVideo();
      else if (!playback?.isPlaying && state === 1) player.pauseVideo();
    }
    const timer = setTimeout(() => { isSyncingRef.current = false; }, 800);
    return () => clearTimeout(timer);
  }, [isPlayerReady, video?.id, playback?.isPlaying, playback?.currentTime, playback?.lastUpdatedAt]);

  useEffect(() => {
    if (!isPlayerReady || !playerRef.current?.setVolume) return;
    playerRef.current.setVolume(volume);
    if (isMuted) playerRef.current.mute();
    else playerRef.current.unMute();
  }, [isPlayerReady, volume, isMuted]);

  return (
    <div className="relative w-full h-full overflow-hidden select-none bg-[#121313]">
      <div ref={containerRef} className="absolute inset-0 w-full h-full cursor-pointer" />
    </div>
  );
}
