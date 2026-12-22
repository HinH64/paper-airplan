import * as THREE from 'three'

/** The cutting mat both the hall and the folding table are made of. */
export function matTexture(across: number, along: number, anisotropy: number): THREE.Texture {
  const size = 512
  const canvas = document.createElement('canvas')
  canvas.width = canvas.height = size
  const pen = canvas.getContext('2d')!
  pen.fillStyle = '#0f6b66'
  pen.fillRect(0, 0, size, size)
  // Fine lines divide each tile in ten, with a heavy one around its edge.
  pen.strokeStyle = '#ffffff24'
  pen.lineWidth = 2
  for (let i = 1; i < 10; i++) {
    const at = (i / 10) * size
    pen.beginPath()
    pen.moveTo(at, 0); pen.lineTo(at, size)
    pen.moveTo(0, at); pen.lineTo(size, at)
    pen.stroke()
  }
  pen.strokeStyle = '#ffffff90'
  pen.lineWidth = 8
  pen.strokeRect(0, 0, size, size)

  const texture = new THREE.CanvasTexture(canvas)
  texture.colorSpace = THREE.SRGBColorSpace
  texture.wrapS = texture.wrapT = THREE.RepeatWrapping
  texture.repeat.set(across, along)
  texture.anisotropy = anisotropy
  return texture
}
