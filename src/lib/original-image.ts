/** Resolve legacy stored thumbnail references to the master without changing records. */
export function originalImagePath(path: string): string {
  return path.replace(/^(products\/)thumbs\//, '$1').replace(/(\/storage\/v1\/(?:object|render\/image)\/(?:public|sign)\/(?:store-images|store-media)\/products\/)thumbs\//, '$1');
}