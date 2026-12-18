
import * as THREE from 'three';

export class FacialRigController {
  constructor({ character, bones }) {
    this.character = character;
    this.bones = bones;
    this.controls = new Map();
    this.panel = null;

    this.groups = [
      {
        id: 'head-jaw',
        label: 'HEAD & JAW',
        match: /^(head|jaw)$/i,
        max: 35
      },
      {
        id: 'eyes',
        label: 'EYES',
        match: /^eye[._]?[LR]$/i,
        max: 20
      },
      {
        id: 'tongue',
        label: 'TONGUE',
        match: /^tongue\d+[LR]?$/i,
        max: 20
      },
      {
        id: 'oris',
        label: 'ORIS · MOUTH MUSCLES',
        match: /^oris\d+[LR]?$/i,
        max: 15
      },
      {
        id: 'levator',
        label: 'LEVATOR · UPPER FACE',
        match: /^levator\d+[LR]?$/i,
        max: 15
      },
      {
        id: 'orbicularis',
        label: 'ORBICULARIS',
        match: /^orbicularis\d+[LR]?$/i,
        max: 15
      },
      {
        id: 'oculi',
        label: 'OCULI · EYE MUSCLES',
        match: /^oculi\d+[LR]?$/i,
        max: 15
      },
      {
        id: 'risorius',
        label: 'RISORIUS · SMILE MUSCLES',
        match: /^risorius\d+[LR]?$/i,
        max: 15
      },
      {
        id: 'temporalis',
        label: 'TEMPORALIS',
        match: /^temporalis\d+[LR]?$/i,
        max: 15
      }
    ];

    this.createPanel();
  }

  createPanel() {
    const panel = document.createElement('details');
    panel.id = 'stella-facial-rig-panel';
    panel.open = false;

    Object.assign(panel.style, {
      position: 'static',
      width: '100%',
      maxHeight: 'none',
      overflow: 'visible',
      zIndex: 'auto',
      marginTop: '14px',
      background: '#171e2b',
      color: '#edf3fc',
      border: '1px solid #42516a',
      borderRadius: '12px',
      padding: '12px',
      boxShadow: '0 5px 25px #0009',
      fontFamily: 'Arial, sans-serif',
      fontSize: '13px',
      boxSizing: 'border-box'
    });

    const heading = document.createElement('summary');
    heading.textContent =
      '🧬 STELLA · FACIAL RIG CALIBRATION';

    heading.style.cssText =
      'font-weight:bold;font-size:14px;padding:10px 4px;' +
      'color:#9ed5ff;cursor:pointer';

    const description = document.createElement('p');
    description.textContent =
      'Select a facial group, then adjust individual bones. ' +
      'Rotations are relative to the original pose.';

    description.style.cssText =
      'font-size:12px;color:#b8c5d8;line-height:1.5';

    this.status = document.createElement('div');
    this.status.textContent = 'Preparing facial controls.';

    this.status.style.cssText =
      'padding:7px;background:#202d40;border-radius:6px;' +
      'margin:8px 0;color:#b9e8cf';

    const resetAll = document.createElement('button');
    resetAll.textContent = 'RESET ALL FACIAL CONTROLS';
    resetAll.style.cssText = this.buttonStyle();

    resetAll.addEventListener('click', () => {
      this.resetAll();
    });

    const controlsContainer = document.createElement('div');

    panel.append(
      heading,
      description,
      resetAll,
      this.status,
      controlsContainer
    );

    let totalFacialBones = 0;

    for (const group of this.groups) {
      const matches = Array.from(this.bones.values())
        .filter(bone => group.match.test(bone.name))
        .sort((a, b) =>
          a.name.localeCompare(b.name)
        );

      totalFacialBones += matches.length;

      const groupSection =
        document.createElement('details');

      groupSection.style.cssText =
        'border-top:1px solid #35445a;padding:8px 0';

      const groupSummary =
        document.createElement('summary');

      groupSummary.textContent =
        group.label + ' (' + matches.length + ')';

      groupSummary.style.cssText =
        'font-weight:bold;padding:7px;' +
        'cursor:pointer;color:#9ed5ff';

      groupSection.appendChild(groupSummary);

      if (matches.length === 0) {
        const missing = document.createElement('p');
        missing.textContent = 'No matching bones found.';
        missing.style.color = '#f5a5a5';
        groupSection.appendChild(missing);
      } else {
        for (const bone of matches) {
          const target = {
            key: bone.name.toLowerCase(),
            label: bone.name,
            max: group.max
          };

          const boneSection =
            document.createElement('details');

          boneSection.style.cssText =
            'border-top:1px solid #29384c;padding:6px 0';

          const boneSummary =
            document.createElement('summary');

          boneSummary.textContent = bone.name;

          boneSummary.style.cssText =
            'padding:6px;cursor:pointer;color:#e3edf9';

          boneSection.appendChild(boneSummary);

          this.addBoneControls(
            boneSection,
            target,
            bone
          );

          groupSection.appendChild(boneSection);
        }
      }

      controlsContainer.appendChild(groupSection);
    }

    const boneList = document.createElement('details');

    boneList.style.cssText =
      'border-top:1px solid #35445a;padding:10px 0';

    const boneSummary = document.createElement('summary');

    boneSummary.textContent =
      'ALL SKELETON BONES (' + this.bones.size + ')';

    boneSummary.style.cssText =
      'font-weight:bold;padding:8px;' +
      'cursor:pointer;color:#9ed5ff';

    const boneNames = document.createElement('pre');

    boneNames.textContent =
      Array.from(this.bones.values())
        .map(bone => bone.name)
        .sort()
        .join('\n');

    boneNames.style.cssText =
      'white-space:pre-wrap;overflow-wrap:anywhere;' +
      'font-size:11px;line-height:1.5;color:#d8e3f2';

    boneList.append(boneSummary, boneNames);
    panel.appendChild(boneList);

    const host = document.querySelector('.debug-section');

    if (host) {
      host.appendChild(panel);
    } else {
      document.body.appendChild(panel);
    }

    this.panel = panel;

    this.setStatus(
      'Facial controls ready. ' +
      totalFacialBones + ' matching facial bones identified.'
    );
  }

  addBoneControls(section, target, bone) {
    const state = {
      bone,
      baseQuaternion: bone.quaternion.clone(),
      values: { x: 0, y: 0, z: 0 },
      sliders: {},
      labels: {}
    };

    this.controls.set(target.key, state);

    for (const axis of ['x', 'y', 'z']) {
      const label = document.createElement('label');

      label.style.cssText =
        'display:block;margin:10px 3px;color:#d8e3f2';

      const title = document.createElement('div');

      title.textContent =
        axis.toUpperCase() + ' rotation: 0°';

      const slider = document.createElement('input');

      slider.type = 'range';
      slider.min = String(-target.max);
      slider.max = String(target.max);
      slider.step = '1';
      slider.value = '0';

      slider.style.cssText =
        'width:100%;margin:7px 0;accent-color:#48b8ff';

      slider.addEventListener('input', () => {
        state.values[axis] = Number(slider.value);

        title.textContent =
          axis.toUpperCase() + ' rotation: ' +
          slider.value + '°';

        this.applyBone(state);
      });

      state.sliders[axis] = slider;
      state.labels[axis] = title;

      label.append(title, slider);
      section.appendChild(label);
    }

    const reset = document.createElement('button');

    reset.textContent = 'Reset ' + target.label;
    reset.style.cssText = this.buttonStyle();

    reset.addEventListener('click', () => {
      this.resetBone(target.key);
    });

    section.appendChild(reset);
  }

  applyBone(state) {
    const radians = Math.PI / 180;

    const rotation = new THREE.Euler(
      state.values.x * radians,
      state.values.y * radians,
      state.values.z * radians,
      'XYZ'
    );

    const delta = new THREE.Quaternion()
      .setFromEuler(rotation);

    state.bone.quaternion
      .copy(state.baseQuaternion)
      .multiply(delta);

    state.bone.updateMatrixWorld(true);

    this.setStatus(
      'Testing ' + state.bone.name +
      ' | X ' + state.values.x +
      '° Y ' + state.values.y +
      '° Z ' + state.values.z + '°'
    );
  }

  resetBone(key) {
    const state = this.controls.get(key);

    if (!state) return;

    state.values = { x: 0, y: 0, z: 0 };

    for (const axis of ['x', 'y', 'z']) {
      state.sliders[axis].value = '0';

      state.labels[axis].textContent =
        axis.toUpperCase() + ' rotation: 0°';
    }

    state.bone.quaternion.copy(state.baseQuaternion);
    state.bone.updateMatrixWorld(true);

    this.setStatus(
      state.bone.name + ' restored to original pose.'
    );
  }

  resetAll() {
    for (const key of this.controls.keys()) {
      this.resetBone(key);
    }

    this.setStatus('All facial controls reset.');
  }

  setStatus(message) {
    if (this.status) {
      this.status.textContent = message;
    }
  }

  buttonStyle() {
    return [
      'width:100%',
      'padding:9px',
      'margin:5px 0',
      'border:1px solid #506783',
      'border-radius:7px',
      'background:#293b54',
      'color:white',
      'font-size:12px',
      'cursor:pointer'
    ].join(';');
  }

  dispose() {
    if (this.panel) {
      this.panel.remove();
    }

    this.panel = null;
  }
  }
                                         
