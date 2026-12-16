"use client";
import { BTN_QUIET, BTN_SECONDARY, BTN_SM } from "@/components/ui/controls";
import { UserCircle } from "@phosphor-icons/react";
import { InfoTooltip } from "@/components/ui/InfoTooltip";
import { useAvatarSrc } from "@/lib/avatar-url";

interface ProfilePhotoCardProps {
  photoUrl: string | null;
  uploading: boolean;
  error: string | null;
  /** Parent is responsible for validation + upload + state. */
  onFileSelected: (file: File) => void;
  onRemove: () => void;
}

const cardCls =
  "bg-surface-container-lowest rounded-2xl p-md sm:p-lg border border-line";

export function ProfilePhotoCard({
  photoUrl,
  uploading,
  error,
  onFileSelected,
  onRemove,
}: ProfilePhotoCardProps) {
  const src = useAvatarSrc(photoUrl);
  return (
    <section className={cardCls}>
      <h2 data-section-title="Profile Photo" className="mb-md flex items-center gap-xs text-headline-md text-on-surface">
        Profile Photo
        <InfoTooltip text="Optional - only some resume templates include a photo. You'll be prompted to add one in Resume Builder if you pick one of those without a photo here yet." />
      </h2>
      <div className="flex items-center gap-lg">
        {photoUrl && src ? (
          // eslint-disable-next-line @next/next/no-img-element
          <img
            src={src}
            alt="Profile photo"
            className="h-16 w-16 shrink-0 rounded-full sm:h-20 sm:w-20 object-cover border border-line"
          />
        ) : (
          <div className="h-16 w-16 shrink-0 rounded-full sm:h-20 sm:w-20 bg-surface-container flex items-center justify-center text-on-surface-variant">
            <UserCircle size={44} />
          </div>
        )}

        <div className="flex flex-col gap-xs">
          <div className="flex items-center gap-sm">
            <label className={`${BTN_SECONDARY} ${BTN_SM} cursor-pointer focus-within:outline-2 focus-within:outline-offset-2 focus-within:outline-primary`}>
              {uploading ? "Uploading…" : photoUrl ? "Replace" : "Upload photo"}
              <input
                type="file"
                accept="image/jpeg,image/png,image/webp"
                disabled={uploading}
                className="sr-only"
                onChange={(e) => {
                  const file = e.target.files?.[0];
                  if (file) onFileSelected(file);
                  e.target.value = "";
                }}
              />
            </label>
            {photoUrl && (
              <button
                type="button"
                onClick={onRemove}
                className={`${BTN_QUIET} ${BTN_SM} enabled:hover:text-error`}
              >
                Remove
              </button>
            )}
          </div>
          <p className="text-caption text-on-surface-variant">
            JPEG, PNG or WebP · up to 5MB · used by templates with a photo.
          </p>
          {error && <p className="text-label-sm text-error">{error}</p>}
        </div>
      </div>
    </section>
  );
}
