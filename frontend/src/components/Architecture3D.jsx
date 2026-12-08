import React, { useEffect, useRef, useState } from "react";
import * as THREE from "three";
import { OrbitControls } from "three/examples/jsm/controls/OrbitControls.js";

export default function Architecture3D({
  modules = [],
  edges = [],
  selectedModule,
  onSelectModule,
}) {
  const mountRef = useRef(null);
  const selectedRef = useRef(selectedModule);
  selectedRef.current = selectedModule;

  const onSelectRef = useRef(onSelectModule);
  onSelectRef.current = onSelectModule;

  const [webglError, setWebglError] = useState(false);
  const [tooltip, setTooltip] = useState(null);

  useEffect(() => {
    const container = mountRef.current;
    if (!container || !modules.length) return;

    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;

    let renderer;
    try {
      renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
    } catch {
      setWebglError(true);
      return;
    }

    const width = container.clientWidth || 640;
    const height = container.clientHeight || 360;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(width, height);
    renderer.setClearColor(0x0f0d1a, 0);
    container.innerHTML = "";
    container.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    const camera = new THREE.PerspectiveCamera(48, width / height, 0.1, 100);
    camera.position.set(0, 3.2, 9.5);

    const controls = new OrbitControls(camera, renderer.domElement);
    controls.enableDamping = true;
    controls.dampingFactor = 0.07;
    controls.minDistance = 4;
    controls.maxDistance = 18;

    scene.add(new THREE.AmbientLight(0xa98bd6, 0.75));
    const l1 = new THREE.PointLight(0x6f9fd8, 1.5, 30);
    l1.position.set(5, 6, 5);
    scene.add(l1);
    const l2 = new THREE.PointLight(0x8b7bd8, 1.4, 30);
    l2.position.set(-5, -4, 4);
    scene.add(l2);

    const group = new THREE.Group();
    scene.add(group);

    const sphereGeo = new THREE.SphereGeometry(1, 20, 20);
    const particleGeo = new THREE.SphereGeometry(0.06, 8, 8);
    const disposables = [sphereGeo, particleGeo];

    const maxFiles = Math.max(1, ...modules.map((m) => m.file_count || 1));
    const nodeMap = new Map();
    const nodeMeshes = [];

    modules.forEach((mod, idx) => {
      const angle = (idx / modules.length) * Math.PI * 2;
      const ring = modules.length > 1 ? 3.2 + (idx % 2) * 0.9 : 0;
      const y = ((idx % 3) - 1) * 0.85;
      const pos = new THREE.Vector3(
        Math.cos(angle) * ring,
        y,
        Math.sin(angle) * ring
      );
      const radius = 0.24 + ((mod.file_count || 1) / maxFiles) * 0.28;
      const isRoot = mod.name === "(root)";
      const baseColor = isRoot ? 0xa98bd6 : idx % 2 === 0 ? 0x6f9fd8 : 0x6fbf9b;

      const mat = new THREE.MeshStandardMaterial({
        color: baseColor,
        emissive: baseColor,
        emissiveIntensity: 0.65,
        roughness: 0.25,
        metalness: 0.2,
      });
      disposables.push(mat);

      const mesh = new THREE.Mesh(sphereGeo, mat);
      mesh.position.copy(pos);
      mesh.scale.setScalar(radius);
      mesh.userData.moduleName = mod.name;
      mesh.userData.fileCount = mod.file_count;

      group.add(mesh);
      nodeMeshes.push(mesh);
      nodeMap.set(mod.name, { mod, pos, radius, baseColor, mat, mesh });
    });

    const edgeObjects = [];
    const particles = [];

    edges.forEach((e, idx) => {
      const src = nodeMap.get(e.source);
      const dst = nodeMap.get(e.target);
      if (!src || !dst) return;

      const mid = new THREE.Vector3()
        .addVectors(src.pos, dst.pos)
        .multiplyScalar(0.5);
      mid.y += 0.9 + (idx % 3) * 0.25;

      const curve = new THREE.QuadraticBezierCurve3(src.pos, mid, dst.pos);
      const points = curve.getPoints(24);
      const geo = new THREE.BufferGeometry().setFromPoints(points);
      const mat = new THREE.LineBasicMaterial({
        color: 0x6f9fd8,
        transparent: true,
        opacity: 0.4,
      });
      disposables.push(geo, mat);

      const line = new THREE.Line(geo, mat);
      group.add(line);
      edgeObjects.push({ source: e.source, target: e.target, curve, mat, line });

      if (particles.length < 28) {
        const pMat = new THREE.MeshBasicMaterial({ color: 0x6fbf9b });
        disposables.push(pMat);
        const pMesh = new THREE.Mesh(particleGeo, pMat);
        group.add(pMesh);
        particles.push({
          curve,
          t: Math.random(),
          speed: 0.25 + Math.min(e.weight || 1, 5) * 0.04,
          mesh: pMesh,
          source: e.source,
          target: e.target,
        });
      }
    });

    const raycaster = new THREE.Raycaster();
    const pointer = new THREE.Vector2(-99, -99);
    let hoveredModule = null;

    function onPointerMove(ev) {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(nodeMeshes, false);
      if (hits.length > 0) {
        const { moduleName, fileCount } = hits[0].object.userData;
        hoveredModule = moduleName;
        renderer.domElement.style.cursor = "pointer";
        setTooltip({
          x: ev.clientX - rect.left + 12,
          y: ev.clientY - rect.top - 12,
          name: moduleName,
          fileCount,
        });
      } else {
        hoveredModule = null;
        renderer.domElement.style.cursor = "grab";
        setTooltip(null);
      }
    }

    function onClick(ev) {
      const rect = renderer.domElement.getBoundingClientRect();
      pointer.x = ((ev.clientX - rect.left) / rect.width) * 2 - 1;
      pointer.y = -((ev.clientY - rect.top) / rect.height) * 2 + 1;
      raycaster.setFromCamera(pointer, camera);
      const hits = raycaster.intersectObjects(nodeMeshes, false);
      if (hits.length > 0 && onSelectRef.current) {
        onSelectRef.current(hits[0].object.userData.moduleName);
      }
    }

    renderer.domElement.addEventListener("pointermove", onPointerMove);
    renderer.domElement.addEventListener("click", onClick);

    let isVisible = true;
    const io = new IntersectionObserver(
      ([entry]) => {
        isVisible = entry.isIntersecting;
      },
      { threshold: 0.05 }
    );
    io.observe(container);

    function onResize() {
      const w = container.clientWidth || 640;
      const h = container.clientHeight || 360;
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
      renderer.setSize(w, h);
    }
    window.addEventListener("resize", onResize);

    let rafId = 0;
    let last = performance.now();
    const targetVec = new THREE.Vector3();

    function animate(now) {
      rafId = requestAnimationFrame(animate);
      const dt = Math.min((now - last) / 1000, 0.05);
      last = now;
      if (!isVisible || document.hidden) return;

      const active = hoveredModule || selectedRef.current;

      if (!prefersReduced) {
        group.rotation.y += dt * 0.09;
      }

      const connected = new Set();
      if (active) {
        connected.add(active);
        edgeObjects.forEach((eo) => {
          if (eo.source === active) connected.add(eo.target);
          if (eo.target === active) connected.add(eo.source);
        });
      }

      nodeMap.forEach((node, name) => {
        const isSel = name === selectedRef.current;
        const isConn = connected.has(name);
        node.mat.emissiveIntensity = isSel ? 1.3 : isConn ? 0.95 : active ? 0.25 : 0.65;
        node.mesh.scale.setScalar(node.radius * (isSel ? 1.25 : 1));
      });

      edgeObjects.forEach((eo) => {
        const hit = active && (eo.source === active || eo.target === active);
        eo.mat.color.setHex(hit ? 0x6fbf9b : 0x6f9fd8);
        eo.mat.opacity = hit ? 0.88 : active ? 0.14 : 0.42;
      });

      if (selectedRef.current && nodeMap.has(selectedRef.current)) {
        const worldPos = nodeMap.get(selectedRef.current).mesh.getWorldPosition(targetVec);
        controls.target.lerp(worldPos, 0.04);
      } else {
        controls.target.lerp(new THREE.Vector3(0, 0, 0), 0.04);
      }

      if (!prefersReduced) {
        particles.forEach((p) => {
          p.t = (p.t + dt * p.speed) % 1;
          p.curve.getPoint(p.t, p.mesh.position);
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
      renderer.domElement.removeEventListener("click", onClick);
      controls.dispose();
      disposables.forEach((d) => d.dispose());
      renderer.dispose();
    };
  }, [modules, edges]);

  if (webglError) {
    return (
      <div className="dag-canvas-wrap" style={{ display: "grid", placeItems: "center" }}>
        <div className="muted">3D Architecture view unavailable without WebGL; inspect modules below.</div>
      </div>
    );
  }

  return (
    <div className="dag-canvas-wrap" style={{ height: 340 }}>
      <div ref={mountRef} style={{ width: "100%", height: "100%" }} />
      <div className="dag-toolbar">
        <span className="badge badge-cyan">3D Module Dependencies</span>
      </div>
      {tooltip && (
        <div className="tooltip-glass" style={{ left: tooltip.x, top: tooltip.y }}>
          <div style={{ fontWeight: 600, color: "#6f9fd8" }}>{tooltip.name}</div>
          <div className="muted">{tooltip.fileCount} file(s) · Click to inspect</div>
        </div>
      )}
    </div>
  );
}
