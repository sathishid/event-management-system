"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useState } from "react";
import { useLanguage } from "@/lib/language";
import {
  adminRequest,
  AdminApiError,
  formatKolkataDate,
  formatKolkataInput,
  kolkataInputToIso,
} from "./admin-api";
import {
  adminErrorText,
  adminText,
  type AdminLanguage,
} from "./admin-copy";
import { playbackPath, type ReviewMedia } from "./review-media";
import { ReviewAssets } from "./ReviewAssets";
import styles from "./admin.module.css";

type View = "home" | "event-new" | "event-edit" | "review" | "users";

type AdminEvent = {
  id: string;
  title: string;
  description?: string;
  startsAt?: string;
  endsAt?: string;
  posterUrl?: string;
  slug?: string;
  shareUrl?: string;
  shareLink?: string;
};

type Submission = {
  id: string;
  name: string;
  place: string;
  score?: number | null;
  isWinner?: boolean;
  prizeInfo?: string | null;
  assets: ReviewMedia[];
  createdAt?: string;
};

type AdminUser = {
  id: string;
  email: string;
  name?: string;
  role: "admin" | "user";
  approved: boolean;
};

type EventForm = {
  title: string;
  description: string;
  startsAt: string;
  endsAt: string;
};

type Feedback = { kind: "success" | "error"; message: string };

function extractList<T>(payload: unknown, key: string): T[] {
  if (Array.isArray(payload)) return payload as T[];
  if (payload && typeof payload === "object") {
    const list = (payload as Record<string, unknown>)[key];
    if (Array.isArray(list)) return list as T[];
  }
  return [];
}

function extractOne<T>(payload: unknown, key: string): T | undefined {
  if (payload && typeof payload === "object" && key in payload) {
    return (payload as Record<string, T>)[key];
  }
  return payload as T | undefined;
}

function messageForError(error: unknown, language: "ta" | "en"): string {
  const message = error instanceof Error ? error.message : "Something went wrong.";
  return adminErrorText(language, message);
}

async function fetchAdminData(view: View, eventId?: string) {
  if (view === "home" || view === "event-new") {
    const payload = await adminRequest<unknown>("/api/admin/events");
    return { events: extractList<AdminEvent>(payload, "events") };
  }
  if (view === "event-edit" && eventId) {
    const payload = await adminRequest<unknown>(
      `/api/admin/events/${encodeURIComponent(eventId)}`,
    );
    const event = extractOne<AdminEvent>(payload, "event");
    if (!event) throw new Error("Event details were not returned.");
    return { event, edit: true };
  }
  if (view === "review" && eventId) {
    const payload = await adminRequest<unknown>(
      `/api/admin/events/${encodeURIComponent(eventId)}/submissions`,
    );
    const details = await adminRequest<unknown>(
      `/api/admin/events/${encodeURIComponent(eventId)}`,
    );
    return {
      submissions: extractList<Submission>(payload, "submissions"),
      event: extractOne<AdminEvent>(details, "event"),
    };
  }
  if (view === "users") {
    const payload = await adminRequest<unknown>("/api/admin/users");
    return { users: extractList<AdminUser>(payload, "users") };
  }
  throw new Error("Event ID is missing.");
}

function AuthState({ error }: { error: AdminApiError }) {
  const { language: currentLanguage } = useLanguage();
  const language: AdminLanguage = currentLanguage === "en" ? "en" : "ta";
  const t = (
    key: Parameters<typeof adminText>[1],
    values?: Parameters<typeof adminText>[2],
  ) => adminText(language, key, values);

  if (error.kind === "unauthenticated") {
    return (
      <section className={styles.stateCard} role="status">
        <p className={styles.kicker}>{t("signInRequired")}</p>
        <h2>{t("signInHeading")}</h2>
        <p>{t("signInDescription")}</p>
        <Link
          className="button button-primary"
          href="/api/auth/signin?callbackUrl=%2Fadmin"
          prefetch={false}
        >
          {t("continueWithGoogle")}
        </Link>
        <p className={styles.note}>{t("passwordSignInNote")}</p>
      </section>
    );
  }

  if (error.kind === "forbidden") {
    return (
      <section className={styles.stateCard} role="alert">
        <p className={styles.kicker}>{t("accessNotApproved")}</p>
        <h2>{t("accountCannotUseAdmin")}</h2>
        <p>{t("approvedAdminOnly")}</p>
      </section>
    );
  }

  if (error.kind === "unavailable") {
    return (
      <section className={styles.stateCard} role="alert">
        <p className={styles.kicker}>{t("serviceUnavailable")}</p>
        <h2>{t("adminServiceUnavailable")}</h2>
        <p>{adminErrorText(language, error.message)}</p>
        <p className={styles.note}>{t("noChangesConfirmed")}</p>
      </section>
    );
  }

  return (
    <section className={styles.stateCard} role="alert">
      <p className={styles.kicker}>{t("couldNotLoadAdminData")}</p>
      <h2>{t("pleaseTryAgain")}</h2>
      <p>{adminErrorText(language, error.message)}</p>
    </section>
  );
}

function FeedbackMessage({ feedback }: { feedback: Feedback | null }) {
  if (!feedback) return null;
  return (
    <p
      className={feedback.kind === "success" ? styles.success : styles.alert}
      role={feedback.kind === "error" ? "alert" : "status"}
    >
      {feedback.message}
    </p>
  );
}

function PosterImage({
  src,
  alt,
  className,
  language,
}: {
  src: string;
  alt: string;
  className: string;
  language: AdminLanguage;
}) {
  const [failed, setFailed] = useState(false);
  if (failed) {
    return (
      <p className={styles.note} role="status">
        {adminText(language, "posterUnavailable")}
      </p>
    );
  }

  return (
    // Poster URLs are public event assets, not submission media.
    // eslint-disable-next-line @next/next/no-img-element
    <img
      className={className}
      src={src}
      alt={alt}
      onError={() => setFailed(true)}
    />
  );
}

function AdminFrame({
  title,
  description,
  children,
}: {
  title: string;
  description: string;
  children: React.ReactNode;
}) {
  const { language: currentLanguage } = useLanguage();
  const language: AdminLanguage = currentLanguage === "en" ? "en" : "ta";
  const t = (key: Parameters<typeof adminText>[1]) => adminText(language, key);

  return (
    <main className={styles.shell}>
      <header className={styles.topbar}>
        <Link className={styles.brand} href="/admin">
          <span className={styles.brandMark} aria-hidden="true">
            ♪
          </span>
          <span>{t("songReview")}</span>
        </Link>
        <nav className={styles.navigation} aria-label={t("adminNavigation")}>
          <Link href="/admin">{t("events")}</Link>
          <Link href="/admin/users">{t("accounts")}</Link>
        </nav>
      </header>
      <header className={styles.pageHeading}>
        <p className={styles.kicker}>{t("organizerWorkspace")}</p>
        <h1>{title}</h1>
        <p>{description}</p>
      </header>
      {children}
    </main>
  );
}

export default function AdminWorkspace({
  view,
  eventId,
}: {
  view: View;
  eventId?: string;
}) {
  const router = useRouter();
  const { language: currentLanguage } = useLanguage();
  const language: AdminLanguage = currentLanguage === "en" ? "en" : "ta";
  const t = (
    key: Parameters<typeof adminText>[1],
    values?: Parameters<typeof adminText>[2],
  ) => adminText(language, key, values);
  const formatDate = (value: string) =>
    Number.isNaN(new Date(value).getTime())
      ? t("dateUnavailable")
      : formatKolkataDate(value, language);
  const title =
    view === "users"
      ? t("usersTitle")
      : view === "review"
        ? t("reviewTitle")
        : view === "event-new"
          ? t("createEventTitle")
          : view === "event-edit"
            ? t("editEventTitle")
            : t("homeTitle");
  const description =
    view === "users"
      ? t("usersDescription")
      : view === "review"
        ? t("reviewDescription")
        : view === "event-new"
          ? t("createEventDescription")
          : view === "event-edit"
            ? t("editEventDescription")
            : t("homeDescription");

  const [accessError, setAccessError] = useState<AdminApiError | null>(null);
  const [loading, setLoading] = useState(true);
  const [feedback, setFeedback] = useState<Feedback | null>(null);
  const [events, setEvents] = useState<AdminEvent[]>([]);
  const [event, setEvent] = useState<AdminEvent | null>(null);
  const [submissions, setSubmissions] = useState<Submission[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [saving, setSaving] = useState(false);
  const [playingId, setPlayingId] = useState<string | null>(null);
  const [playbackUrls, setPlaybackUrls] = useState<Record<string, string>>({});
  const [form, setForm] = useState<EventForm>({
    title: "",
    description: "",
    startsAt: "",
    endsAt: "",
  });

  const load = useCallback(() => {
    return fetchAdminData(view, eventId)
      .then((data) => {
        if (data.events) setEvents(data.events);
        if (data.submissions) setSubmissions(data.submissions);
        if (data.users) setUsers(data.users);
        if (data.event) {
          const loadedEvent = data.event;
          setEvent(loadedEvent);
          if (data.edit) {
            setForm({
              title: loadedEvent.title ?? "",
              description: loadedEvent.description ?? "",
              startsAt: loadedEvent.startsAt
                ? formatKolkataInput(loadedEvent.startsAt)
                : "",
              endsAt: loadedEvent.endsAt
                ? formatKolkataInput(loadedEvent.endsAt)
                : "",
            });
          }
        }
      })
      .catch((error: unknown) => {
        if (error instanceof AdminApiError) setAccessError(error);
        else setFeedback({ kind: "error", message: messageForError(error, language) });
      })
      .finally(() => setLoading(false));
  }, [eventId, language, view]);

  useEffect(() => {
    void load();
  }, [load]);

  function refresh(clearFeedback = true) {
    setLoading(true);
    setAccessError(null);
    if (clearFeedback) setFeedback(null);
    return load();
  }

  const rankedSubmissions = useMemo(
    () =>
      [...submissions].sort(
        (a, b) => (b.score ?? -Infinity) - (a.score ?? -Infinity),
      ),
    [submissions],
  );

  async function saveEvent(eventForm: EventForm) {
    setSaving(true);
    setFeedback(null);
    try {
      if (!eventForm.title.trim()) throw new Error("Event title is required.");
      const startsAt = kolkataInputToIso(eventForm.startsAt);
      const endsAt = kolkataInputToIso(eventForm.endsAt);
      if (new Date(endsAt) <= new Date(startsAt)) {
        throw new Error("The end time must be after the start time.");
      }
      const body = JSON.stringify({
        title: eventForm.title.trim(),
        description: eventForm.description.trim(),
        startsAt,
        endsAt,
      });

      if (view === "event-new") {
        const result = await adminRequest<unknown>("/api/admin/events", {
          method: "POST",
          body,
        });
        const created = extractOne<AdminEvent>(result, "event");
        if (!created?.id) {
          setFeedback({
            kind: "error",
            message: t("errorNewEventIdMissing"),
          });
          return;
        }
        router.push(`/admin/events/${encodeURIComponent(created.id)}`);
        return;
      }

      if (!eventId) throw new Error("Event ID is missing.");
      await adminRequest<unknown>(
        `/api/admin/events/${encodeURIComponent(eventId)}`,
        { method: "PATCH", body },
      );
      setFeedback({ kind: "success", message: t("eventSaved") });
      await refresh(false);
    } catch (error) {
      if (error instanceof AdminApiError) setAccessError(error);
      else setFeedback({ kind: "error", message: messageForError(error, language) });
    } finally {
      setSaving(false);
    }
  }

  async function uploadPoster(file: File | undefined) {
    if (!file || !eventId) return;
    if (!file.type.startsWith("image/")) {
      setFeedback({ kind: "error", message: t("errorImageRequired") });
      return;
    }
    setSaving(true);
    setFeedback(null);
    try {
      const ticket = await adminRequest<{
        url?: string;
        uploadUrl?: string;
        posterUrl?: string;
      }>(
        `/api/admin/events/${encodeURIComponent(eventId)}/poster-upload`,
        {
          method: "POST",
          body: JSON.stringify({
            fileName: file.name,
            contentType: file.type,
            sizeBytes: file.size,
          }),
        },
      );
      const uploadUrl = ticket.url ?? ticket.uploadUrl;
      if (!uploadUrl) {
        throw new Error("The server did not return a poster upload URL.");
      }
      const uploadResponse = await fetch(uploadUrl, {
        method: "PUT",
        headers: { "Content-Type": file.type },
        body: file,
      });
      if (!uploadResponse.ok) {
        throw new Error("Poster upload did not complete. Please try again.");
      }
      const details = await adminRequest<unknown>(
        `/api/admin/events/${encodeURIComponent(eventId)}`,
      );
      const refreshed = extractOne<AdminEvent>(details, "event");
      if (refreshed) setEvent(refreshed);
      const verified = ticket.posterUrl || refreshed?.posterUrl;
      setFeedback({
        kind: verified ? "success" : "error",
        message: verified
          ? t("posterUploaded")
          : t("posterUploadedUnconfirmed"),
      });
    } catch (error) {
      if (error instanceof AdminApiError) setAccessError(error);
      else setFeedback({ kind: "error", message: messageForError(error, language) });
    } finally {
      setSaving(false);
    }
  }

  async function saveSubmission(
    submission: Submission,
    patch: { score?: number; isWinner?: boolean; prizeInfo?: string },
  ) {
    setFeedback(null);
    try {
      await adminRequest<unknown>(
        `/api/admin/submissions/${encodeURIComponent(submission.id)}`,
        { method: "PATCH", body: JSON.stringify(patch) },
      );
      setFeedback({ kind: "success", message: t("reviewUpdateSaved") });
      await refresh(false);
    } catch (error) {
      if (error instanceof AdminApiError) setAccessError(error);
      else setFeedback({ kind: "error", message: messageForError(error, language) });
    }
  }

  async function updateUser(user: AdminUser, approved: boolean) {
    setSaving(true);
    setFeedback(null);
    try {
      await adminRequest<unknown>(
        `/api/admin/users/${encodeURIComponent(user.id)}`,
        {
          method: "PATCH",
          body: JSON.stringify({
            role: approved ? "admin" : user.role,
            approved,
          }),
        },
      );
      setFeedback({
        kind: "success",
        message: approved ? t("administratorAccessApproved") : t("accessRevoked"),
      });
      await refresh(false);
    } catch (error) {
      if (error instanceof AdminApiError) setAccessError(error);
      else setFeedback({ kind: "error", message: messageForError(error, language) });
    } finally {
      setSaving(false);
    }
  }

  async function setUserRole(user: AdminUser, role: "admin" | "user") {
    setSaving(true);
    setFeedback(null);
    try {
      await adminRequest<unknown>(
        `/api/admin/users/${encodeURIComponent(user.id)}`,
        {
          method: "PATCH",
          body: JSON.stringify({ role, approved: user.approved }),
        },
      );
      setFeedback({ kind: "success", message: t("accountRoleUpdated") });
      await refresh(false);
    } catch (error) {
      if (error instanceof AdminApiError) setAccessError(error);
      else setFeedback({ kind: "error", message: messageForError(error, language) });
    } finally {
      setSaving(false);
    }
  }

  async function loadPlayback(submission: Submission, asset: ReviewMedia) {
    const playbackKey = `${submission.id}:${asset.assetId}`;
    setPlayingId(playbackKey);
    setFeedback(null);
    try {
      const result = await adminRequest<{ url: string; expiresAt?: string }>(
        playbackPath(submission.id, asset.assetId),
      );
      if (!result.url) throw new Error("No playback URL was returned.");
      setPlaybackUrls((previous) => ({
        ...previous,
        [playbackKey]: result.url,
      }));
    } catch (error) {
      if (error instanceof AdminApiError) setAccessError(error);
      else setFeedback({ kind: "error", message: messageForError(error, language) });
    } finally {
      setPlayingId(null);
    }
  }

  const page = (
    <AdminFrame title={title} description={description}>
      {accessError ? (
        <div className={styles.stack}>
          <AuthState error={accessError} />
          <button className={styles.secondaryButton} onClick={() => void refresh()}>
            {t("tryAgain")}
          </button>
        </div>
      ) : loading ? (
        <p className={styles.loading} role="status">
          {t("loadingWorkspace")}
        </p>
      ) : (
        <div className={styles.stack}>
          <FeedbackMessage feedback={feedback} />
          {view === "home" && (
            <>
              <div className={styles.actionRow}>
                <p className={styles.note}>
                  {t("eventClosingNote")}
                </p>
                <Link className="button button-primary" href="/admin/events/new">
                  {t("createEvent")}
                </Link>
              </div>
              {events.length === 0 ? (
                <section className={styles.emptyState}>
                  <h2>{t("noEvents")}</h2>
                  <p>{t("createEventHint")}</p>
                </section>
              ) : (
                <div className={styles.cardList}>
                  {events.map((item) => (
                    <article className={styles.eventCard} key={item.id}>
                      {item.posterUrl && (
                        <PosterImage
                          key={item.posterUrl}
                          src={item.posterUrl}
                          alt=""
                          className={styles.poster}
                          language={language}
                        />
                      )}
                      <div className={styles.eventContent}>
                        <div className={styles.titleLine}>
                          <h2>{item.title}</h2>
                          <span className={styles.badge}>{t("event")}</span>
                        </div>
                        {item.startsAt && (
                          <p className={styles.eventDate}>
                            {formatDate(item.startsAt)}
                            {item.endsAt && ` – ${formatDate(item.endsAt)}`}
                          </p>
                        )}
                        {item.description && (
                          <p className={styles.eventDescription}>{item.description}</p>
                        )}
                        <div className={styles.actionRow}>
                          <Link
                            className={styles.secondaryButton}
                            href={`/admin/events/${encodeURIComponent(item.id)}`}
                          >
                            {t("editEvent")}
                          </Link>
                          <Link
                            className={styles.secondaryButton}
                            href={`/admin/events/${encodeURIComponent(item.id)}/review`}
                          >
                            {t("reviewEntries")}
                          </Link>
                        </div>
                      </div>
                    </article>
                  ))}
                </div>
              )}
            </>
          )}

          {(view === "event-new" || view === "event-edit") && (
            <section className={styles.panel}>
              {view === "event-edit" && (
                <div className={styles.sharePanel}>
                  <div>
                    <p className={styles.kicker}>{t("uniqueEventLink")}</p>
                    <p className={styles.shareUrl}>
                      {event?.shareUrl ||
                        event?.shareLink ||
                        (event?.slug && typeof window !== "undefined"
                          ? `${window.location.origin}/events/${event.slug}`
                          : t("shareLinkUnavailable"))}
                    </p>
                    <p className={styles.note}>
                      {t("submissionExpiryNote")}
                    </p>
                  </div>
                  {event?.shareUrl || event?.shareLink || event?.slug ? (
                    <button
                      className={styles.secondaryButton}
                      onClick={() =>
                        void navigator.clipboard
                          .writeText(
                            event.shareUrl ??
                              event.shareLink ??
                              `${window.location.origin}/events/${event.slug}`,
                          )
                          .then(() =>
                            setFeedback({
                              kind: "success",
                              message: t("shareLinkCopied"),
                            }),
                          )
                          .catch(() =>
                            setFeedback({
                              kind: "error",
                              message: t("copyLinkFailed"),
                            }),
                          )
                      }
                    >
                      {t("copyLink")}
                    </button>
                  ) : null}
                </div>
              )}
              <form
                className={styles.form}
                onSubmit={(submitEvent) => {
                  submitEvent.preventDefault();
                  void saveEvent(form);
                }}
              >
                <label className={styles.field}>
                  <span>{t("eventTitle")}</span>
                  <input
                    required
                    maxLength={160}
                    value={form.title}
                    onChange={(change) =>
                      setForm({ ...form, title: change.target.value })
                    }
                  />
                </label>
                <label className={styles.field}>
                  <span>{t("description")}</span>
                  <textarea
                    rows={4}
                    maxLength={3000}
                    value={form.description}
                    onChange={(change) =>
                      setForm({ ...form, description: change.target.value })
                    }
                  />
                </label>
                <label className={styles.field}>
                  <span>{t("startsAt")} · Asia/Kolkata</span>
                  <input
                    required
                    type="datetime-local"
                    value={form.startsAt}
                    onChange={(change) =>
                      setForm({ ...form, startsAt: change.target.value })
                    }
                  />
                </label>
                <label className={styles.field}>
                  <span>{t("endsAt")} · Asia/Kolkata</span>
                  <input
                    required
                    type="datetime-local"
                    value={form.endsAt}
                    onChange={(change) =>
                      setForm({ ...form, endsAt: change.target.value })
                    }
                  />
                </label>
                <p className={styles.note}>
                  {t("timesApiNote")}
                </p>
                <button className="button button-primary" disabled={saving}>
                  {saving
                    ? t("saving")
                    : view === "event-new"
                      ? t("createEvent")
                      : t("saveEvent")}
                </button>
              </form>

              {view === "event-edit" && (
                <div className={styles.posterSection}>
                  <h2>{t("eventPoster")}</h2>
                  {event?.posterUrl && (
                    <PosterImage
                      key={event.posterUrl}
                      src={event.posterUrl}
                      alt={t("currentEventPoster")}
                      className={styles.posterPreview}
                      language={language}
                    />
                  )}
                  <label className={styles.field}>
                    <span>{t("uploadImagePoster")}</span>
                    <input
                      accept="image/*"
                      type="file"
                      disabled={saving}
                      onChange={(change) => {
                        void uploadPoster(change.target.files?.[0]);
                        change.currentTarget.value = "";
                      }}
                    />
                  </label>
                  <p className={styles.note}>
                    {t("posterUploadNote")}
                  </p>
                </div>
              )}
            </section>
          )}

          {view === "review" && (
            <>
              <div className={styles.reviewIntro}>
                <div>
                  <p className={styles.kicker}>{event?.title ?? t("eventSubmissions")}</p>
                  <p className={styles.note}>
                    {t("reviewPlaybackNote")}
                  </p>
                </div>
                <span className={styles.badge}>
                  {submissions.length}{" "}
                  {t(submissions.length === 1 ? "entry" : "entries")}
                </span>
              </div>
              {rankedSubmissions.length === 0 ? (
                <section className={styles.emptyState}>
                  <h2>{t("noSubmissions")}</h2>
                  <p>{t("submissionsHint")}</p>
                </section>
              ) : (
                <div className={styles.cardList}>
                  {rankedSubmissions.map((submission, index) => {
                    return (
                      <article className={styles.submissionCard} key={submission.id}>
                        <div className={styles.submissionHeading}>
                          <span className={styles.rank}>#{index + 1}</span>
                          <div>
                            <h2>{submission.name}</h2>
                            <p>{submission.place}</p>
                          </div>
                          {submission.isWinner && (
                            <span className={styles.winner}>{t("winner")}</span>
                          )}
                        </div>
                        <div className={styles.submissionActions}>
                          {submission.createdAt && (
                            <span className={styles.note}>
                              {t("submitted")} {formatDate(submission.createdAt)}
                            </span>
                          )}
                        </div>
                        <ReviewAssets
                          submissionId={submission.id}
                          name={submission.name}
                          assets={submission.assets ?? []}
                          playbackUrls={playbackUrls}
                          playingId={playingId}
                          language={language}
                          onPlay={(asset) => void loadPlayback(submission, asset)}
                        />
                        <div className={styles.reviewForm}>
                          <label className={styles.field}>
                            <span>{t("score")}</span>
                            <input
                              aria-label={t("scoreFor", { name: submission.name })}
                              type="number"
                              min="0"
                              step="any"
                              defaultValue={submission.score ?? ""}
                              onBlur={(change) => {
                                const value = change.target.value;
                                if (value === "") return;
                                const score = Number(value);
                                if (
                                  Number.isInteger(score) &&
                                  Number.isFinite(score) &&
                                  score >= 0 &&
                                  score !== submission.score
                                ) {
                                  void saveSubmission(submission, { score });
                                }
                              }}
                            />
                          </label>
                          <button
                            className={
                              submission.isWinner
                                ? styles.winnerButton
                                : styles.secondaryButton
                            }
                            onClick={() =>
                              void saveSubmission(submission, {
                                isWinner: !submission.isWinner,
                              })
                            }
                          >
                            {submission.isWinner ? t("removeWinner") : t("markWinner")}
                          </button>
                          <label className={styles.field}>
                            <span>{t("prizeDetailsAdminOnly")}</span>
                            <input
                              aria-label={t("prizeDetailsFor", { name: submission.name })}
                              maxLength={300}
                              defaultValue={submission.prizeInfo ?? ""}
                              onBlur={(change) => {
                                const prizeInfo = change.target.value.trim();
                                if (prizeInfo !== (submission.prizeInfo ?? "")) {
                                  void saveSubmission(submission, { prizeInfo });
                                }
                              }}
                            />
                          </label>
                        </div>
                      </article>
                    );
                  })}
                </div>
              )}
            </>
          )}

          {view === "users" && (
            <>
              <section className={styles.notice}>
                <strong>{t("superAdminApprovalOnly")}</strong> {t("superAdminRule")}
              </section>
              {users.length === 0 ? (
                <section className={styles.emptyState}>
                  <h2>{t("noRegisteredUsers")}</h2>
                  <p>{t("usersSignInHint")}</p>
                </section>
              ) : (
                <div className={styles.cardList}>
                  {users.map((user) => (
                    <article className={styles.userCard} key={user.id}>
                      <div>
                        <h2>{user.name || user.email}</h2>
                        {user.name && <p>{user.email}</p>}
                        <p>
                          {user.role === "admin" ? t("administrator") : t("user")} ·{" "}
                          {user.approved ? t("approved") : t("pending")}
                        </p>
                      </div>
                      <label className={styles.field}>
                        <span>{t("role")}</span>
                        <select
                          aria-label={t("roleFor", { email: user.email })}
                          value={user.role}
                          disabled={saving}
                          onChange={(change) =>
                            void setUserRole(
                              user,
                              change.target.value as "admin" | "user",
                            )
                          }
                        >
                          <option value="user">{t("user")}</option>
                          <option value="admin">{t("admin")}</option>
                        </select>
                      </label>
                      <button
                        className={
                          user.approved
                            ? styles.secondaryButton
                            : "button button-primary"
                        }
                        disabled={saving}
                        onClick={() => void updateUser(user, !user.approved)}
                      >
                        {user.approved ? t("revokeAccess") : t("approveAsAdmin")}
                      </button>
                    </article>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
      )}
    </AdminFrame>
  );

  return page;
}
