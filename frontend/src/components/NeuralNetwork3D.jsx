import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

const PALETTE = [0x6f9fd8, 0x6fbf9b, 0xa98bd6, 0x8b7bd8];
const LAYER_NAMES = ["Commit Stream", "Branch Topology", "Module Graph", "Code Intelligence"];

function createGlowTexture() {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const ctx = canvas.getContext("2d");
  const grad = ctx.createRadialGradient(32, 32, 2, 32, 32, 32);
  grad.addColorStop(0, "rgba(255,255,255,0.95)");
  grad.addColorStop(0.35, "rgba(255,255,255,0.35)");
  grad.addColorStop(1, "rgba(255,255,255,0)");
  ctx.fillStyle = grad;
  ctx.fillRect(0, 0, 64, 64);
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

export default function NeuralNetwork3D({ height = 250, stats = null }) {
  const mountRef = useRef(null);
  const [webglError, setWebglError] = useState(false);
  const [tooltip, setTooltip] = useState(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container) return;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({
        antialias: true,
        alpha: true,
        powerPreference: "high-performance",
      });
    } catch {
      setWebglError(true);
      return;
    }

    const width = container.clientWidth || 800;
    const h = container.clientHeight || height;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, h);
    renderer.setClearColor(0x0f0d1a, 0);
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(46, width / h, 0.1, 100);
    camera.position.set(0, 1.2, 11.5);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.06;
    controls.enablePan = false;
    controls.minDistance = 6;
    controls.maxDistance = 18;

    scene.add(new THREE.AmbientLight(0x8b7bd8, 0.7));
    const cyanLight = new THREE.PointLight(0x6f9fd8, 1.4, 28);
    cyanLight.position.set(6, 4, 6);
    scene.add(cyanLight);
    const purpleLight = new THREE.PointLight(0xa98bd6, 1.4, 28);
    purpleLight.position.set(-6, -3, 5);
    scene.add(purpleLight);

    const networkGroup = new THREE.Group();
    scene.add(networkGroup);

    const glowTex = createGlowTexture();
    const sharedGeo = new THREE.SphereGeometry(1, 16, 16);
    const particleGeo = new THREE.SphereGeometry(0.055, 8, 8);

    const layerCounts = [6, 8, 8, 5];
    const layerX = [-4.2, -1.4, 1.4, 4.2];
    const nodes = [];
    const nodeMeshes = [];
    const disposables = [sharedGeo, particleGeo, glowTex];

    layerCounts.forEach((count, lIdx) => {
      for (let i = 0; i < count; i++) {
        const angle = (i / count) * Math.PI * 2 + lIdx * 0.5;
        const radius = 1.25 + (i % 3) * 0.58;
        const basePos = new THREE.Vector3(
          layerX[lIdx] + (Math.random() - 0.5) * 0.45,
          Math.sin(angle) * radius * 0.72,
          Math.cos(angle) * radius * 0.85
        );
        const colorHex = PALETTE[(lIdx + i) % PALETTE.length];
        const size = 0.12 + ((i + lIdx) % 3) * 0.045;

        const mat = new THREE.MeshStandardMaterial({
          color: colorHex,
          emissive: colorHex,
          emissiveIntensity: 0.75,
          roughness: 0.25,
          metalness: 0.2,
        });
        disposables.push(mat);

        const mesh = new THREE.Mesh(sharedGeo, mat);
        mesh.scale.setScalar(size);
        mesh.position.copy(basePos);

        const spriteMat = new THREE.SpriteMaterial({
          map: glowTex,
          color: colorHex,
          transparent: true,
          opacity: 0.45,
          blending: THREE.AdditiveBlending,
          depthWrite: false,
        });
        disposables.push(spriteMat);
        const sprite = new THREE.Sprite(spriteMat);
        sprite.scale.setScalar(4.8);
        mesh.add(sprite);

        networkGroup.add(mesh);
        const label = `${LAYER_NAMES[lIdx]} · Node ${i + 1}`;
        const nodeObj = {
          index: nodes.length,
          layer: lIdx,
          basePos,
          size,
          phase: Math.random() * Math.PI * 2,
          mesh,
          spriteMat,
          mat,
          label,
          edges: [],
        };
        mesh.userData.nodeIndex = nodeObj.index;
        nodes.push(nodeObj);
        nodeMeshes.push(mesh);
      }
    });

    // Connect adjacent layers
    const edges = [];
    for (let l = 0; l < layerCounts.length - 1; l++) {
      const srcLayer = nodes.filter((n) => n.layer === l);
      const dstLayer = nodes.filter((n) => n.layer === l + 1);
      srcLayer.forEach((src, sIdx) => {
        for (let k = 0; k < 2; k++) {
          const dst = dstLayer[(sIdx + k * 2) % dstLayer.length];
          const lineGeo = new THREE.BufferGeometry().setFromPoints([
            src.basePos.clone(),
            dst.basePos.clone(),
          ]);
          const lineMat = new THREE.LineBasicMaterial({
            color: l % 2 === 0 ? 0x6f9fd8 : 0x8b7bd8,
            transparent: true,
            opacity: 0.24,
          });
          disposables.push(lineGeo, lineMat);
          const line = new THREE.Line(lineGeo, lineMat);
          networkGroup.add(line);
          const edgeObj = {
            src,
            dst,
            line,
            lineGeo,
            lineMat,
            baseColor: l % 2 === 0 ? 0x6f9fd8 : 0x8b7bd8,
            phase: (edges.length * 0.35) % (Math.PI * 2),
          };
          src.edges.push(edgeObj);
          dst.edges.push(edgeObj);
          edges.push(edgeObj);
        }
      });
    }

    // Luminous travelling particles along selected edges
    const particles = [];
    const particleStep = Math.max(1, Math.floor(edges.length / 18));
    for (let i = 0; i < edges.length; i += particleStep) {
      const pMat = new THREE.MeshBasicMaterial({
        color: i % 2 === 0 ? 0x6fbf9b : 0x6f9fd8,
        transparent: true,
        opacity: 0.85,
      });
      disposables.push(pMat);
      const pMesh = new THREE.Mesh(particleGeo, pMat);
      networkGroup.add(pMesh);
      particles.push({
        edge: edges[i],
        t: Math.random(),
        speed: 0.22 + Math.random() * 0.22,
        mesh: pMesh,
      });
    }

    // Hover Raycaster & subtle mouse parallax
    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2(-99, -99);
    const mouseParallax = { x: 0, y: 0 };
    let hoveredIndex = -1;

    function onPointerMove(e) {
      const rect = renderer.domElement.getBoundingClientRect();
      const nx = ((e.clientX - rect.left) / rect.width) * 2 - 1;
      const ny = -((e.clientY - rect.top) / rect.height) * 2 + 1;
      pointer.set(nx, ny);
      mouseParallax.x = nx * 0.55;
      mouseParallax.y = ny * 0.35;

      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(nodeMeshes, false);
      if (hits.length > 0) {
        const idx = hits[0].object.userData.nodeIndex;
        hoveredIndex = idx;
        renderer.domElement.style.cursor = "pointer";
        setTooltip({
          x: e.clientX - rect.left + 12,
          y: e.clientY - rect.top - 12,
          label: nodes[idx].label,
          connections: nodes[idx].edges.length,
        });
      } else {
        hoveredIndex = -1;
        renderer.domElement.style.cursor = "grab";
        setTooltip(null);
      }
    }

    function onPointerLeave() {
      hoveredIndex = -1;
      setTooltip(null);
      mouseParallax.x = 0;
      mouseParallax.y = 0;
    }

    renderer.domElement.addEventListener("pointermove", onPointerMove);
    renderer.domElement.addEventListener("pointerleave", onPointerLeave);

    let isVisible = true;
    const io = new IntersectionObserver(
      ([entry]) => {
        isVisible = entry.isIntersecting;
      },
      { threshold: 0.05 }
    );
    io.observe(container);

    function onResize() {
      if (!container) return;
      const w = container.clientWidth || 800;
      const nh = container.clientHeight || height;
      camera.aspect = w / nh;
      camera.updateProjectionMatrix();
      renderer.setSize(w, nh);
    }
    window.addEventListener("resize", onResize);

    let rafId = 0;
    let lastTime = performance.now();
    const tmpVec = new THREE.Vector3();

    function animate(now) {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min((now - lastTime) / 1000, 0.05);
      lastTime = now;
      const t = now * 0.001;

      if (!isVisible || document.hidden) return;

      if (!prefersReduced) {
        networkGroup.rotation.y += dt * 0.11;
        networkGroup.rotation.x = Math.sin(t * 0.25) * 0.07;

        camera.position.x += (mouseParallax.x - camera.position.x) * 0.03;
        camera.position.y += (1.2 + mouseParallax.y - camera.position.y) * 0.03;
      }

      nodes.forEach((n) => {
        if (!prefersReduced) {
          n.mesh.position.y = n.basePos.y + Math.sin(t * 1.1 + n.phase) * 0.13;
          n.mesh.position.z = n.basePos.z + Math.cos(t * 0.9 + n.phase) * 0.09;
          const pulse = 1 + Math.sin(t * 2.0 + n.phase) * 0.09;
          const hoverBoost = hoveredIndex === n.index ? 1.45 : 1;
          n.mesh.scale.setScalar(n.size * pulse * hoverBoost);
          n.spriteMat.opacity = hoveredIndex === n.index ? 0.85 : 0.35 + Math.sin(t * 2 + n.phase) * 0.12;
        }
      });

      const hoveredNode = hoveredIndex >= 0 ? nodes[hoveredIndex] : null;
      edges.forEach((e) => {
        const posArr = e.lineGeo.attributes.position.array;
        posArr[0] = e.src.mesh.position.x;
        posArr[1] = e.src.mesh.position.y;
        posArr[2] = e.src.mesh.position.z;
        posArr[3] = e.dst.mesh.position.x;
        posArr[4] = e.dst.mesh.position.y;
        posArr[5] = e.dst.mesh.position.z;
        e.lineGeo.attributes.position.needsUpdate = true;

        const isHighlighted =
          hoveredNode && (e.src === hoveredNode || e.dst === hoveredNode);
        if (isHighlighted) {
          e.lineMat.color.setHex(0x6fbf9b);
          e.lineMat.opacity = 0.82;
        } else {
          e.lineMat.color.setHex(e.baseColor);
          e.lineMat.opacity = 0.18 + (Math.sin(t * 1.6 - e.phase) + 1) * 0.11;
        }
      });

      if (!prefersReduced) {
        particles.forEach((p) => {
          p.t = (p.t + dt * p.speed) % 1;
          tmpVec.lerpVectors(p.edge.src.mesh.position, p.edge.dst.mesh.position, p.t);
          p.mesh.position.copy(tmpVec);
        });
      }

      controls.update();
      renderer.render(scene, camera);
    }

    rafId = requestAnimationFrame(animate);

    return () => {
      cancelAnimationFrame(rafId);
      io.disconnect();
      window.removeEventListener("resize", onResize);
      renderer.domElement.removeEventListener("pointermove", onPointerMove);
      renderer.domElement.removeEventListener("pointerleave", onPointerLeave);
      controls.dispose();
      disposables.forEach((d) => d.dispose());
      renderer.dispose();
    };
  }, [height]);

  if (webglError) {
    return (
      <div className="hero-3d-wrap" style={{ height, display: "grid", placeItems: "center" }}>
        <div className="muted">3D WebGL unavailable on this device — repository exploration remains fully active.</div>
      </div>
    );
  }

  return (
    <div className="hero-3d-wrap" style={{ height }}>
      <div ref={mountRef} style={{ width: "100%", height: "100%" }} />
      <div className="hero-3d-overlay">
        <div className="hero-3d-controls">
          <span className="badge badge-cyan">
            <span className="pulse-dot" /> 3D Neural Intelligence Core
          </span>
          {stats && (
            <span className="badge badge-purple">
              {stats.commits} commits · {stats.modules} modules
            </span>
          )}
        </div>
        <div className="muted" style={{ fontSize: "0.75rem" }}>
          Drag to orbit · Scroll to zoom · Hover nodes to inspect connections
        </div>
      </div>
      {tooltip && (
        <div className="tooltip-glass" style={{ left: tooltip.x, top: tooltip.y }}>
          <div style={{ fontWeight: 600, color: "#6f9fd8" }}>{tooltip.label}</div>
          <div className="muted">{tooltip.connections} active connections</div>
        </div>
      )}
    </div>
  );
}
