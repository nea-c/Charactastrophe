import * as T from 'three'

// The dye is shared by the whole style. One brightness value per vertex
// scales all three color channels.
export function strandMaterial(roughness: number) {
  const material = new T.MeshStandardMaterial({roughness,side:T.DoubleSide})
  material.onBeforeCompile = shader => {
    shader.vertexShader = 'attribute float shade;\nvarying float vShade;\n'+
      shader.vertexShader.replace('#include <color_vertex>','vShade = shade;')
    shader.fragmentShader = 'varying float vShade;\n'+shader.fragmentShader
      .replace('#include <color_fragment>','diffuseColor.rgb *= vShade;')
      .replace('#include <normal_fragment_begin>','#include <normal_fragment_begin>\nnormal *= faceDirection;')
  }
  return material
}

// Both views use exactly the same vertices, roots and tips. The distant
// view joins every other row of each ribbon, never two different strands.
export function ribbonIndices(rows: number[] | Uint8Array, columns: 2 | 3, reverse = false) {
  let steps = 0, distantSteps = 0
  for (const n of rows) {
    steps += n
    distantSteps += Math.ceil(n/2)
  }
  const stride = 6*(columns-1)
  const fullCount = stride*steps
  const count = fullCount+(distantSteps===steps ? 0 : distantSteps*stride)
  const ArrayType = (steps+rows.length)*columns>65535 ? Uint32Array : Uint16Array
  const array = new ArrayType(count)
  let at = 0
  function write(skip: number) {
    let base = 0
    for (const n of rows) {
      for (let i=0;i<n;i+=skip) {
        const start = base+i*columns, end = base+Math.min(n,i+skip)*columns
        for (let j=0;j<columns-1;j++) {
          const a = start+j, b = end+j
          array[at++] = a
          array[at++] = reverse ? a+1 : b
          array[at++] = reverse ? b : a+1
          array[at++] = reverse ? b : a+1
          array[at++] = reverse ? a+1 : b
          array[at++] = b+1
        }
      }
      base += (n+1)*columns
    }
  }
  write(1)
  if (count>fullCount) write(2)
  return {array,fullCount}
}

// Keep both ranges in one GPU buffer. Zooming only changes the draw call.
export class StrandIndex extends T.BufferAttribute {
  private fullCount: number

  constructor(data: ReturnType<typeof ribbonIndices>) {
    super(data.array,1)
    this.fullCount = data.fullCount
  }

  select(geometry: T.BufferGeometry, distant: boolean) {
    if (distant && this.count>this.fullCount) {
      geometry.setDrawRange(this.fullCount,this.count-this.fullCount)
    } else {
      geometry.setDrawRange(0,this.fullCount)
    }
  }
}
