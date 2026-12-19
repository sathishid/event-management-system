import { playableMedia, type ReviewMedia } from "./review-media";
import { adminText, type AdminLanguage } from "./admin-copy";
import styles from "./admin.module.css";

export function ReviewAssets({
  submissionId,
  name,
  language,
  assets,
  playbackUrls,
  playingId,
  onPlay,
}: {
  submissionId: string;
  name: string;
  language: AdminLanguage;
  assets: ReviewMedia[];
  playbackUrls: Record<string, string>;
  playingId: string | null;
  onPlay: (asset: ReviewMedia) => void;
}) {
  const media = playableMedia(assets);
  if (media.length === 0) {
    return (
      <p className={styles.note}>
        {adminText(language, "noCompletedMedia")}
      </p>
    );
  }

  return media.map((asset) => {
    const key = `${submissionId}:${asset.assetId}`;
    const mediaUrl = playbackUrls[key];
    const kind = adminText(language, asset.kind);
    return (
      <div className={styles.mediaAsset} key={asset.assetId}>
        <button
          className={styles.secondaryButton}
          disabled={playingId !== null}
          onClick={() => onPlay(asset)}
        >
          {playingId === key
            ? adminText(language, "loadingMedia", { kind })
            : mediaUrl
              ? adminText(language, "refreshMedia", { kind })
              : adminText(language, "playMedia", { kind })}
        </button>
        {mediaUrl &&
          (asset.kind === "video" ? (
            <video
              aria-label={adminText(language, "videoFor", { name })}
              className={styles.media}
              controls
              playsInline
              src={mediaUrl}
            >
              {adminText(language, "browserCannotPlayVideo")}
            </video>
          ) : (
            <audio
              aria-label={adminText(language, "audioFor", { name })}
              className={styles.audio}
              controls
              src={mediaUrl}
            >
              {adminText(language, "browserCannotPlayAudio")}
            </audio>
          ))}
      </div>
    );
  });
}
