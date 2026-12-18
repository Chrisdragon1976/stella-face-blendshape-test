import * as THREE from 'three';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { FaceLandmarker, FilesetResolver } from '@mediapipe/tasks-vision';
import { ARKitBlendshapeMapper } from './arkit-mapper.js';
import characterUrl from './female-base-mesh-base_female.glb?url';
import { FacialRigController } from './facial-rig-controller.js';

class FaceToBlendshape3D {
  constructor() {
    this.faceLandmarker = null;
    this.character = null;
    this.bones = new Map();
    this.currentImage = null;
    this.blendshapes = {};
    this.init();
  }

  async init() {
    this.initThree();
    this.events();
    await Promise.all([
      this.initFaceTracker(),
      this.loadCharacter()
    ]);
    this.animate();
  }

  initThree() {
    const canvas = document.getElementById('canvas3d');
    const box = canvas.parentElement;

    this.scene = new THREE.Scene();
    this.scene.background = new THREE.Color(0x10131b);

    this.camera = new THREE.PerspectiveCamera(
      35,
      box.clientWidth / box.clientHeight,
      0.01,
      100
    );
    this.camera.position.set(0, 0.4, 3.5);

    this.renderer = new THREE.WebGLRenderer({
      canvas,
      antialias: true,
      preserveDrawingBuffer: true
    });

    this.renderer.setSize(box.clientWidth, box.clientHeight);
    this.renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;

    this.controls = new OrbitControls(this.camera, canvas);
    this.controls.enableDamping = true;

    this.scene.add(
      new THREE.HemisphereLight(0xffffff, 0x55505a, 2)
    );

    const key = new THREE.DirectionalLight(0xffffff, 2.2);
    key.position.set(2, 4, 5);
    this.scene.add(key);

    const fill = new THREE.DirectionalLight(0xffffff, 1);
    fill.position.set(-4, 1, 2);
    this.scene.add(fill);

    const rim = new THREE.DirectionalLight(0xffffff, 1.4);
    rim.position.set(0, 3, -4);
    this.scene.add(rim);

    window.addEventListener('resize', () => this.resize());
  }

  async initFaceTracker() {
    try {
      const vision = await FilesetResolver.forVisionTasks(
        'https://cdn.jsdelivr.net/npm/@mediapipe/tasks-vision@0.10.14/wasm'
      );

      this.faceLandmarker = await FaceLandmarker.createFromOptions(
        vision,
        {
          baseOptions: {
            modelAssetPath:
              'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/latest/face_landmarker.task',
            delegate: 'GPU'
          },
          outputFaceBlendshapes: true,
          outputFacialTransformationMatrixes: true,
          runningMode: 'IMAGE',
          numFaces: 1
        }
      );

      this.status(
        'Face tracking ready. Load a photo to analyse facial expressions.',
        'success'
      );
    } catch (e) {
      console.error(e);
      this.status(
        'Face tracking unavailable: ' + e.message,
        'error'
      );
    }
  }

  loadCharacter() {
    return new Promise((resolve, reject) => {
      this.status('Loading the full rigged character...', 'loading');

      new GLTFLoader().load(
        characterUrl,
        gltf => {
          this.character = gltf.scene;
          this.character.name = 'StellaCharacter';

          this.character.traverse(n => {
            if (n.isMesh) {
              n.castShadow = true;
              n.receiveShadow = true;

              const materials = Array.isArray(n.material)
                ? n.material
                : [n.material];

              materials.filter(Boolean).forEach(m => {
                m.side = THREE.DoubleSide;

                // Stage 1 complexion pass: warm golden-brown skin.
                // The source GLB currently has one shared clay material,
                // so this deliberately affects the complete character.
                // Eye-specific materials will be separated in Stage 2.
                m.color.set('#A66C4C');

                // Skin-like, non-metallic surface response.
                // Geometry, UVs, skin weights and skeleton remain unchanged.
                if ('roughness' in m) {
                  m.roughness = 0.68;
                }
                if ('metalness' in m) {
                  m.metalness = 0;
                }

                m.needsUpdate = true;
              });
            }

            if (n.isBone) {
              this.bones.set(n.name.toLowerCase(), n);
            }
          });

          // Preserve the original geometry, skin weights,
          // skeleton and materials.
          this.character.updateMatrixWorld(true);

          const bounds = new THREE.Box3().setFromObject(
            this.character
          );

          const size = bounds.getSize(new THREE.Vector3());
          const center = bounds.getCenter(new THREE.Vector3());

          const height = 2.15;
          const scale = height / Math.max(size.y, 0.001);

          this.character.scale.setScalar(scale);

          this.character.position.set(
            -center.x * scale,
            -bounds.min.y * scale,
            -center.z * scale
          );

          this.character.updateMatrixWorld(true);
          this.scene.add(this.character);

          this.controls.target.set(0, height * 0.52, 0);

          this.camera.position.set(
            0,
            height * 0.55,
            3.5
          );

          this.camera.lookAt(this.controls.target);
          this.controls.update();
          
this.facialRigController = new FacialRigController({
  character: this.character,
  bones: this.bones
});


          let meshes = 0;
          let vertices = 0;
          let skinned = 0;

          this.character.traverse(n => {
            if (n.isMesh) {
              meshes++;
              vertices +=
                n.geometry?.attributes?.position?.count || 0;

              if (n.isSkinnedMesh) skinned++;
            }
          });

          const info = document.getElementById('rigInfo');

          if (info) {
            info.textContent =
              `Loaded: female-base-mesh-base_female.glb\n` +
              `Mesh objects: ${meshes}\n` +
              `Vertices: ${vertices.toLocaleString()}\n` +
              `Skeleton bones: ${this.bones.size}\n` +
              `Skinned meshes: ${skinned}\n` +
              `Facial morph targets: 0 (bone-driven rig requires calibration)`;
          }

          document.getElementById('exportBtn').disabled = false;

          this.status(
            'Full rigged character loaded. Original materials and skeleton preserved.',
            'success'
          );

          resolve();
        },
        undefined,
        e => {
          console.error(e);
          this.status(
            'Character load failed. Check the GLB filename and location.',
            'error'
          );
          reject(e);
        }
      );
    });
  }

  events() {
    const area = document.getElementById('uploadArea');
    const input = document.getElementById('fileInput');

    area.addEventListener('click', () => input.click());

    area.addEventListener('dragover', e => {
      e.preventDefault();
      area.classList.add('dragover');
    });

    area.addEventListener('dragleave', () => {
      area.classList.remove('dragover');
    });

    area.addEventListener('drop', e => {
      e.preventDefault();
      area.classList.remove('dragover');

      const f = e.dataTransfer.files[0];

      if (f?.type.startsWith('image/')) {
        this.loadImage(f);
      }
    });

    input.addEventListener('change', e => {
      if (e.target.files[0]) {
        this.loadImage(e.target.files[0]);
      }
    });

    document.getElementById('processBtn')
      .addEventListener('click', () => this.processImage());

    document.getElementById('exportBtn')
      .addEventListener('click', () => this.exportGLB());
  }

  loadImage(file) {
    const reader = new FileReader();

    reader.onload = e => {
      const preview = document.getElementById('preview');
      preview.src = e.target.result;
      preview.style.display = 'block';

      const img = new Image();

      img.onload = () => {
        this.currentImage = img;
        document.getElementById('processBtn').disabled = false;

        this.status(
          'Photo loaded. Ready to analyse.',
          'success'
        );
      };

      img.src = e.target.result;
    };

    reader.readAsDataURL(file);
  }

  processImage() {
    if (!this.currentImage) return;

    if (!this.faceLandmarker) {
      this.status(
        'Face tracker is still loading. Wait and retry.',
        'error'
      );
      return;
    }

    const btn = document.getElementById('processBtn');

    try {
      btn.disabled = true;
      document.getElementById('processBtnText').textContent =
        'Analysing...';

      const result = this.faceLandmarker.detect(this.currentImage);

      if (!result.faceLandmarks?.length) {
        throw new Error('No face detected.');
      }

      const cats =
        result.faceBlendshapes?.[0]?.categories || [];

      this.blendshapes =
        new ARKitBlendshapeMapper().mapMediaPipeToARKit(
          cats,
          result.faceLandmarks[0]
        );

      this.showBlendshapes();

      this.status(
        'Facial landmarks and expression values detected. Character geometry remains intact.',
        'success'
      );
    } catch (e) {
      console.error(e);
      this.status(
        'Face analysis failed: ' + e.message,
        'error'
      );
    } finally {
      btn.disabled = false;
      document.getElementById('processBtnText').textContent =
        'Analyse Face';
    }
  }

  showBlendshapes() {
    const panel = document.getElementById('blendshapesPanel');
    const list = document.getElementById('blendshapesList');

    list.innerHTML = '';

    Object.entries(this.blendshapes)
      .filter(([, v]) => v > 0.01)
      .sort((a, b) => b[1] - a[1])
      .forEach(([name, value]) => {
        const item = document.createElement('div');
        item.className = 'blendshape-item';

        const label = document.createElement('span');
        label.className = 'blendshape-name';
        label.textContent = name;

        const amount = document.createElement('span');
        amount.className = 'blendshape-value';
        amount.textContent = (value * 100).toFixed(1) + '%';

        item.append(label, amount);
        list.appendChild(item);
      });

    panel.style.display = 'block';
  }

  async exportGLB() {
    if (!this.character) return;

    const btn = document.getElementById('exportBtn');
    btn.disabled = true;

    this.status('Exporting rigged character...', 'loading');

    try {
      const exporter = new GLTFExporter();
      const root = cloneSkinned(this.character);

      await new Promise((resolve, reject) => {
        exporter.parse(
          root,
          result => {
            if (!(result instanceof ArrayBuffer)) {
              return reject(
                new Error('Exporter did not return a binary GLB.')
              );
            }

            const blob = new Blob(
              [result],
              { type: 'model/gltf-binary' }
            );

            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');

            a.href = url;
            a.download = 'stella-rigged-character.glb';
            a.click();

            URL.revokeObjectURL(url);
            resolve();
          },
          reject,
          {
            binary: true,
            embedImages: true,
            maxTextureSize: 2048
          }
        );
      });

      this.status('Rigged character exported.', 'success');
    } catch (e) {
      console.error(e);
      this.status('Export failed: ' + e.message, 'error');
    } finally {
      btn.disabled = false;
    }
  }

  status(message, type) {
    const el = document.getElementById('status');

    if (el) {
      el.textContent = message;
      el.className = 'status ' + type;
      el.style.display = 'block';
    }
  }

  resize() {
    const box = this.renderer.domElement.parentElement;

    this.camera.aspect =
      box.clientWidth / box.clientHeight;

    this.camera.updateProjectionMatrix();

    this.renderer.setSize(
      box.clientWidth,
      box.clientHeight
    );
  }

  animate() {
    requestAnimationFrame(() => this.animate());

    this.controls.update();

    this.renderer.render(
      this.scene,
      this.camera
    );
  }
}

new FaceToBlendshape3D();
