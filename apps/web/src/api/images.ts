// Typed API calls for the images resource.
// All functions return the unwrapped data payload — callers never see the envelope.
import { apiClient } from './client'
import type { ImageDto, ImageVariantDto, UploadResponseDto, ApiSuccess } from '@snapgate/shared'

// Uploads a single image and returns { id, status: 'PENDING' }
// Validation happens asynchronously — poll getImageById for the final result
export async function uploadImage(file: File): Promise<UploadResponseDto> {
  const form = new FormData()
  form.append('file', file)
  const res = await apiClient.post<ApiSuccess<UploadResponseDto>>('/images', form)
  return res.data.data
}

// Returns all images (up to 100). Used by the polling hook to refresh the UI.
export async function listImages(): Promise<ImageDto[]> {
  const res = await apiClient.get<ApiSuccess<ImageDto[]>>('/images?limit=100')
  return res.data.data
}

// Generates a short-lived presigned S3 URL to display an image in the browser
export async function getPresignedUrl(
  id: string,
  variant: 'original' | 'converted' = 'original',
): Promise<string> {
  const res = await apiClient.get<ApiSuccess<{ url: string }>>(`/images/${id}/url?variant=${variant}`)
  return res.data.data.url
}

// Deletes an image record and its associated S3 files
export async function deleteImage(id: string): Promise<void> {
  await apiClient.delete(`/images/${id}`)
}

// Returns all pipeline variants (THUMBNAIL, WEB, FULL) with presigned S3 URLs
export async function getVariants(id: string): Promise<ImageVariantDto[]> {
  const res = await apiClient.get<ApiSuccess<ImageVariantDto[]>>(`/images/${id}/variants`)
  return res.data.data
}
