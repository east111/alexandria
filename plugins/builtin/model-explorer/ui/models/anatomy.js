// The human body, from BodyParts3D 4.0 (see anatomy-data.js for the licence).
// Part ids match the node names build/anatomy.mjs writes.
import { THREE, parseModel } from '../vendor/engine.js'

const PARTS = {
  nose: ['Nose', 'Warms, moistens and filters the air you breathe in.'],
  pharynx: [
    'Pharynx (throat)',
    'A shared passage: air heads to the larynx, food to the esophagus.',
  ],
  larynx: [
    'Larynx (voice box)',
    'Holds the vocal cords and closes during swallowing to keep food out of the airway.',
  ],
  trachea: [
    'Trachea (windpipe)',
    'A tube held open by rings of cartilage that carries air toward the lungs.',
  ],
  bronchi: [
    'Bronchi',
    'The trachea splits into two main bronchi, which branch again and again inside the lungs.',
  ],
  'lung-right': [
    'Right lung',
    'Has three lobes. Gas exchange happens in millions of tiny air sacs called alveoli.',
  ],
  'lung-left': ['Left lung', 'Has two lobes, leaving room for the heart.'],
  'pulmonary-vessels': [
    'Pulmonary arteries and veins',
    'Arteries bring oxygen-poor blood into the lungs; veins return oxygen-rich blood to the heart.',
  ],
  diaphragm: [
    'Diaphragm',
    'A dome of muscle. When it contracts it flattens, and air is drawn into the lungs.',
  ],
  heart: [
    'Heart',
    'A four-chambered pump. The right side sends blood to the lungs, the left side to the body.',
  ],
  aorta: [
    'Aorta',
    'The largest artery. Carries oxygen-rich blood from the left ventricle to the body.',
  ],
  'vena-cava-superior': [
    'Superior vena cava',
    'Returns oxygen-poor blood from the head and arms to the right atrium.',
  ],
  'vena-cava-inferior': [
    'Inferior vena cava',
    'Returns oxygen-poor blood from the lower body to the right atrium.',
  ],
  'pulmonary-trunk': [
    'Pulmonary trunk',
    'Carries oxygen-poor blood from the right ventricle toward the lungs.',
  ],
  esophagus: [
    'Esophagus',
    'A muscular tube that pushes swallowed food down to the stomach.',
  ],
  stomach: [
    'Stomach',
    'Churns food with acid and enzymes, starting the digestion of protein.',
  ],
  liver: [
    'Liver',
    'Makes bile, stores sugar as glycogen and clears toxins from the blood.',
  ],
  gallbladder: [
    'Gallbladder',
    'Stores bile from the liver and releases it to help digest fat.',
  ],
  pancreas: [
    'Pancreas',
    'Releases digestive enzymes into the gut, and insulin and glucagon into the blood.',
  ],
  'small-intestine': [
    'Small intestine',
    'Where most digestion finishes and most nutrients are absorbed.',
  ],
  'large-intestine': [
    'Large intestine',
    'Absorbs water and salts and houses most of the gut bacteria.',
  ],
  rectum: ['Rectum', 'Stores waste until it leaves the body.'],
  'kidney-right': [
    'Right kidney',
    'Filters the blood, balancing water and salts and making urine.',
  ],
  'kidney-left': [
    'Left kidney',
    'Filters the blood, balancing water and salts and making urine.',
  ],
  ureters: ['Ureters', 'Two tubes that carry urine from the kidneys to the bladder.'],
  bladder: ['Urinary bladder', 'A stretchy bag that stores urine.'],
  'adrenal-glands': [
    'Adrenal glands',
    'Sit on top of the kidneys and release adrenaline and cortisol.',
  ],
  spleen: [
    'Spleen',
    'Filters the blood, recycles old red blood cells and stores white blood cells.',
  ],
  thymus: [
    'Thymus',
    'Where T cells of the immune system mature. Largest in childhood.',
  ],
  cerebrum: [
    'Cerebrum',
    'The largest part of the brain: thought, memory, senses and voluntary movement.',
  ],
  cerebellum: ['Cerebellum', 'Coordinates balance and fine movement.'],
  brainstem: [
    'Brainstem',
    'Controls breathing, heart rate and other functions you never think about.',
  ],
  'spinal-cord': [
    'Spinal cord',
    'Carries signals between the brain and the body, and runs simple reflexes itself.',
  ],
  skull: ['Skull', 'Protects the brain and shapes the face.'],
  spine: [
    'Vertebral column',
    'Thirty-three vertebrae that support the body and shield the spinal cord.',
  ],
  'rib-cage': [
    'Rib cage',
    'Twelve pairs of ribs and the sternum, protecting the heart and lungs.',
  ],
  pelvis: ['Pelvis', 'Carries the weight of the upper body to the legs.'],
  'shoulder-girdle': [
    'Shoulder girdle',
    'The collarbones and shoulder blades, which attach the arms to the trunk.',
  ],
  'arm-right': ['Right arm bones', 'Humerus, radius, ulna and the bones of the hand.'],
  'arm-left': ['Left arm bones', 'Humerus, radius, ulna and the bones of the hand.'],
  'leg-right': [
    'Right leg bones',
    'Femur, kneecap, tibia, fibula and the bones of the foot.',
  ],
  'leg-left': [
    'Left leg bones',
    'Femur, kneecap, tibia, fibula and the bones of the foot.',
  ],
  skin: ['Skin', 'The largest organ: a waterproof barrier that also senses and cools.'],
}
const SYSTEMS = [
  [
    'respiratory',
    'Respiratory system',
    'nose pharynx larynx trachea bronchi lung-right lung-left diaphragm',
  ],
  [
    'circulatory',
    'Circulatory system',
    'heart aorta vena-cava-superior vena-cava-inferior pulmonary-trunk pulmonary-vessels',
  ],
  [
    'digestive',
    'Digestive system',
    'pharynx esophagus stomach liver gallbladder pancreas small-intestine large-intestine rectum',
  ],
  ['urinary', 'Urinary system', 'kidney-right kidney-left ureters bladder'],
  ['nervous', 'Nervous system', 'cerebrum cerebellum brainstem spinal-cord'],
  ['endocrine', 'Endocrine glands', 'adrenal-glands pancreas thymus'],
  ['immune', 'Lymphatic organs', 'spleen thymus'],
  [
    'skeletal',
    'Skeleton',
    'skull spine rib-cage pelvis shoulder-girdle arm-right arm-left leg-right leg-left',
  ],
  ['skin', 'Skin', 'skin'],
]

export async function build() {
  const { default: data } = await import('./anatomy-data.js')
  const { scene } = await parseModel(
    'glb',
    Uint8Array.from(atob(data), (c) => c.charCodeAt(0)),
  )
  const root = new THREE.Group()
  const parts = []
  // holder > pump > mesh: the viewer moves the holder, breathing and the
  // heartbeat scale the pump, and the mesh keeps its own decoding transform.
  const moving = {}
  for (const mesh of [...scene.children]) {
    const about = PARTS[mesh.name]
    if (!about) continue
    const holder = new THREE.Group()
    const pump = new THREE.Group()
    pump.add(mesh)
    holder.add(pump)
    root.add(holder)
    moving[mesh.name] = {
      pump,
      centre: new THREE.Box3().setFromObject(mesh).getCenter(new THREE.Vector3()),
    }
    parts.push({ id: mesh.name, name: about[0], note: about[1], objects: [holder] })
  }
  const swell = (id, x, y, z, lift = 0) => {
    const { pump, centre } = moving[id]
    pump.scale.set(x, y, z)
    pump.position.set(
      centre.x * (1 - x),
      centre.y * (1 - y) + lift,
      centre.z * (1 - z),
    )
  }
  const state = { breathe: true, beat: true }
  return {
    title: 'Human anatomy',
    credit:
      'Anatomy from BodyParts3D, © The Database Center for Life Science, licensed under CC Attribution 4.0 International. Lung surfaces are computed envelopes.',
    root,
    parts,
    animations: [],
    groups: SYSTEMS.map(([id, name, ids]) => ({ id, name, parts: ids.split(' ') })),
    view: { ghost: ['skin'] },
    controls: [],
    toggles: [
      {
        id: 'breathe',
        label: 'Breathing',
        value: true,
        apply: (on) => (state.breathe = on),
      },
      {
        id: 'beat',
        label: 'Heartbeat',
        value: true,
        apply: (on) => (state.beat = on),
      },
    ],
    tick(seconds) {
      const air = state.breathe ? (1 - Math.cos(seconds * 1.5)) / 2 : 0
      for (const id of ['lung-right', 'lung-left'])
        swell(id, 1 + air * 0.05, 1 + air * 0.045, 1 + air * 0.07)
      swell('diaphragm', 1, 1 - air * 0.3, 1, -air * 0.012)
      const phase = (seconds * 1.15) % 1
      const pulse = state.beat
        ? Math.exp(-phase * 9) + 0.6 * Math.exp(-Math.abs(phase - 0.28) * 14)
        : 0
      swell('heart', 1 + pulse * 0.035, 1 + pulse * 0.035, 1 + pulse * 0.035)
      return state.breathe || state.beat
    },
  }
}
