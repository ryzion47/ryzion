import { useEffect, useState, useRef } from "react";
import { motion, AnimatePresence } from "motion/react";
import { useServerFn } from "@tanstack/react-start";
import {
  Camera,
  Scan,
  Download,
  Lock,
  ShieldCheck,
  RefreshCw,
  Loader2,
  ImageIcon,
  Sparkles,
  CheckCircle2,
  X,
  ExternalLink,
} from "lucide-react";
import { toast } from "sonner";
import { unlockGuestPhotosBySelfie, getPublicAlbumFaceScanInfo } from "@/lib/face-search.functions";
import { recordConsent } from "@/lib/consent.functions";
import {
  ConsentCheckboxes,
  ConsentFootnote,
  initialConsentState,
  requiredConsentsGiven,
  toDecisions,
  type ConsentState,
} from "@/components/ryzion/consent-checkboxes";
import type { ConsentPurpose } from "@/lib/consent";

interface PublicGuestGalleryProps {
  albumId?: string;
}

const FACE_SCAN_PURPOSES: ConsentPurpose[] = ["face_recognition"];

/**
 * One matched photo. `viewUrl` is the full-resolution original and is only used for download;
 * the grid shows `thumbUrl` (~400px) and the lightbox `previewUrl` (~1600px), so opening the
 * results doesn't pull every 10 MB original onto the guest's phone.
 */
type MatchedPhoto = {
  assetId: string;
  similarity: number;
  viewUrl: string;
  thumbUrl: string | null;
  previewUrl: string | null;
};

/** Longest edge of the selfie we send. Plenty for face matching (the camera path uses 640). */
const SELFIE_MAX_EDGE = 1024;

/**
 * Shrink a picked photo to a small JPEG data URL before it leaves the phone.
 *
 * "Upload from Gallery" used to send the original file as base64 — a 4–8 MB phone photo became a
 * 6–11 MB request, and Vercel rejects any request body over 4.5 MB with "Request Entity Too
 * Large" before the server fn runs. A 1024px JPEG is ~100–300 KB and matches just as well.
 * createImageBitmap honours EXIF rotation, so sideways phone photos come out upright.
 */
async function downscaleSelfie(file: File): Promise<string> {
  const bitmap = await createImageBitmap(file, { imageOrientation: "from-image" });
  try {
    const scale = Math.min(1, SELFIE_MAX_EDGE / Math.max(bitmap.width, bitmap.height));
    const canvas = document.createElement("canvas");
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const ctx = canvas.getContext("2d");
    if (!ctx) throw new Error("no 2d canvas context");
    ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    return canvas.toDataURL("image/jpeg", 0.85);
  } finally {
    bitmap.close();
  }
}

function resolveAlbumId(propsId?: string): string {
  if (propsId && propsId.trim()) return propsId.trim();
  if (typeof window === "undefined") return "";
  const parts = window.location.pathname.split("/").filter(Boolean);
  const lastPart = parts[parts.length - 1];
  if (lastPart && lastPart !== "gallery" && lastPart !== "events") {
    return lastPart;
  }
  const params = new URLSearchParams(window.location.search);
  return params.get("albumId") || "";
}

export function PublicGuestGallery({ albumId: initialAlbumId }: PublicGuestGalleryProps) {
  const _unlockPhotos = useServerFn(unlockGuestPhotosBySelfie);
  const _getAlbumInfo = useServerFn(getPublicAlbumFaceScanInfo);
  const _recordConsent = useServerFn(recordConsent);

  const [albumId, setAlbumId] = useState<string>(() => resolveAlbumId(initialAlbumId));
  const [albumInfo, setAlbumInfo] = useState<{
    id: string;
    name: string;
    coverTint: string;
    organizationName: string;
    coverPhotoUrl: string | null;
    photosCount: number;
    facesCount: number;
  } | null>(null);

  const [loadingInfo, setLoadingInfo] = useState(true);
  const [step, setStep] = useState<"locked" | "camera" | "scanning" | "unlocked">("locked");

  // Facial analysis is the single most sensitive thing this product does to someone
  // who never signed up for it. The box used to start ticked — meaning the very first
  // interaction a guest had with the feature was a consent they had not given. It now
  // starts false, and the capture buttons stay disabled until it is ticked, so the
  // affirmative action DPDP s.6(1) requires happens before the camera opens rather
  // than being checked after the image is already in hand.
  const [consent, setConsent] = useState<ConsentState>(() =>
    initialConsentState(FACE_SCAN_PURPOSES),
  );
  const consentGiven = requiredConsentsGiven(FACE_SCAN_PURPOSES, consent);
  const [matchedPhotos, setMatchedPhotos] = useState<MatchedPhoto[]>([]);
  const [selectedPhoto, setSelectedPhoto] = useState<MatchedPhoto | null>(null);
  const [selfiePreview, setSelfiePreview] = useState<string | null>(null);
  const [videoStream, setVideoStream] = useState<MediaStream | null>(null);
  const videoRef = useRef<HTMLVideoElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mobileCamRef = useRef<HTMLInputElement>(null);

  // Load Album metadata
  useEffect(() => {
    const targetId = resolveAlbumId(initialAlbumId);
    if (targetId) {
      setAlbumId(targetId);
      setLoadingInfo(true);
      _getAlbumInfo({ data: { albumId: targetId } })
        .then((info) => {
          if (info) setAlbumInfo(info);
        })
        .catch((err) => console.warn("Failed to load album info:", err))
        .finally(() => setLoadingInfo(false));
    } else {
      setLoadingInfo(false);
    }
  }, [initialAlbumId]);

  // Clean up webcam stream on unmount
  useEffect(() => {
    return () => {
      if (videoStream) {
        videoStream.getTracks().forEach((t) => t.stop());
      }
    };
  }, [videoStream]);

  const startCamera = async () => {
    try {
      setStep("camera");
      const stream = await navigator.mediaDevices.getUserMedia({
        video: { facingMode: "user", width: { ideal: 640 }, height: { ideal: 640 } },
      });
      setVideoStream(stream);
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
      }
    } catch (err) {
      console.warn("Direct webcam access not supported or denied, triggering mobile camera:", err);
      if (mobileCamRef.current) {
        mobileCamRef.current.click();
      } else if (fileInputRef.current) {
        fileInputRef.current.click();
      }
      setStep("locked");
    }
  };

  const capturePhotoFromCamera = () => {
    if (!videoRef.current) return;
    const canvas = document.createElement("canvas");
    canvas.width = videoRef.current.videoWidth || 640;
    canvas.height = videoRef.current.videoHeight || 640;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    ctx.drawImage(videoRef.current, 0, 0, canvas.width, canvas.height);
    const base64 = canvas.toDataURL("image/jpeg", 0.85);

    if (videoStream) {
      videoStream.getTracks().forEach((t) => t.stop());
      setVideoStream(null);
    }

    setSelfiePreview(base64);
    performFaceSearch(base64);
  };

  const handleFileUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    // Reset so picking the same photo again still fires onChange.
    e.target.value = "";
    if (!file) return;

    try {
      const base64 = await downscaleSelfie(file);
      setSelfiePreview(base64);
      performFaceSearch(base64);
    } catch (err) {
      console.warn("Could not read the selected photo:", err);
      toast.error("We couldn't read that photo. Please try a different one or take a selfie.");
    }
  };

  const performFaceSearch = async (base64Data: string) => {
    // Belt and braces: the buttons are already disabled without consent, but this is
    // the only place the selfie leaves the browser, so the check lives here too.
    if (!consentGiven) {
      toast.error("Please tick the consent box before we analyse your selfie.");
      return;
    }

    // Written before the image is sent, not after a match comes back — a receipt that
    // only exists for successful scans is not a record of what we processed.
    void _recordConsent({
      data: {
        collectionPoint: "guest_face_scan",
        subjectKind: "guest",
        subjectRef: albumId || resolveAlbumId(initialAlbumId) || undefined,
        decisions: toDecisions(FACE_SCAN_PURPOSES, consent),
      },
    }).catch(() => {
      /* the guest's search must not fail because the ledger did */
    });

    const targetId = albumId || resolveAlbumId(initialAlbumId);
    if (!targetId) {
      toast.error("Event album not found. Please verify the shared link.");
      setStep("locked");
      return;
    }

    setStep("scanning");
    try {
      const res = await _unlockPhotos({
        data: {
          albumId: targetId,
          selfieBase64: base64Data,
          // No threshold: the server's default (0.5) is also its privacy floor. This used to
          // send 0.4, which the server rejects outright, so every search failed with a
          // validation error once the upload size issue was fixed.
        },
      });

      if (!res.ok) {
        toast.error(
          res.message || "No face was detected. Please try another selfie with better lighting.",
        );
        setStep("locked");
        return;
      }

      setMatchedPhotos(res.photos);
      setStep("unlocked");
      if (res.matchedCount > 0) {
        toast.success(`Found ${res.matchedCount} photo(s) of you!`);
      } else {
        toast.info("No matching photos found in this event folder.");
      }
    } catch (err: any) {
      console.error("Face Search error:", err);
      toast.error(err?.message || "Failed to scan event photos. Please try again.");
      setStep("locked");
    }
  };

  const downloadAll = () => {
    matchedPhotos.forEach((p, idx) => {
      setTimeout(() => {
        const link = document.createElement("a");
        link.href = p.viewUrl;
        link.download = `event_photo_${idx + 1}.jpg`;
        document.body.appendChild(link);
        link.click();
        document.body.removeChild(link);
      }, idx * 300);
    });
    toast.success(`Downloading ${matchedPhotos.length} photos...`);
  };

  return (
    <div className="min-h-screen bg-[#07070b] text-white selection:bg-indigo-500 selection:text-white pb-20">
      {/* Top Navbar */}
      <header className="border-b border-white/10 bg-black/40 backdrop-blur-xl sticky top-0 z-40">
        <div className="mx-auto max-w-5xl px-4 h-16 flex items-center justify-between">
          <div className="flex items-center gap-2.5">
            <div className="w-8 h-8 rounded-xl bg-gradient-to-br from-indigo-500 to-purple-600 flex items-center justify-center font-bold text-sm shadow-md">
              R
            </div>
            <span className="font-semibold text-sm tracking-tight text-white">Ryzion OS</span>
          </div>

          <div className="inline-flex items-center gap-1.5 px-3 py-1 rounded-full bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-xs font-medium">
            <ShieldCheck className="h-3.5 w-3.5" />
            Guest Privacy Protected
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-4xl px-4 pt-8 space-y-6">
        {/* Event Header Banner */}
        <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-b from-white/[0.04] to-white/[0.01] p-6 sm:p-8 shadow-2xl backdrop-blur-xl">
          <div className="flex flex-col sm:flex-row items-center sm:items-start gap-6 text-center sm:text-left">
            {albumInfo?.coverPhotoUrl ? (
              <img
                src={albumInfo.coverPhotoUrl}
                alt={albumInfo.name}
                className="w-24 h-24 sm:w-28 sm:h-28 rounded-2xl object-cover border-2 border-white/20 shadow-xl flex-shrink-0"
              />
            ) : (
              <div
                className={`w-24 h-24 sm:w-28 sm:h-28 rounded-2xl bg-gradient-to-br ${albumInfo?.coverTint || "from-rose-300 via-fuchsia-300 to-violet-400"} flex-shrink-0 flex items-center justify-center text-4xl shadow-inner`}
              >
                📸
              </div>
            )}

            <div className="min-w-0 flex-1">
              <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-indigo-500/10 border border-indigo-500/20 text-indigo-300 text-xs font-semibold mb-2">
                <Lock className="h-3 w-3" />
                Private Face Scan Event
              </div>
              <h1 className="text-2xl sm:text-3xl font-bold text-white tracking-tight">
                {albumInfo?.name || (loadingInfo ? "Loading Event..." : "Event Gallery")}
              </h1>
              <p className="text-sm text-white/60 mt-1.5 leading-relaxed">
                Hosted by{" "}
                <strong className="text-white">
                  {albumInfo?.organizationName || "Event Host"}
                </strong>{" "}
                · Photos are private to each guest. Take a selfie below to view and download all
                photos of you.
              </p>
            </div>
          </div>
        </div>

        {/* State 1: Locked Landing Portal */}
        {step === "locked" && (
          <div className="max-w-xl mx-auto py-12 px-6 rounded-3xl border border-white/10 bg-gradient-to-b from-white/[0.04] to-white/[0.01] text-center shadow-2xl backdrop-blur-xl">
            <div className="inline-flex items-center justify-center p-4 rounded-2xl bg-indigo-500/10 border border-indigo-500/20 text-indigo-400 mb-4 shadow-sm">
              <Camera className="h-8 w-8" />
            </div>

            <h2 className="text-xl sm:text-2xl font-bold text-white tracking-tight">
              Unlock Your Event Photos
            </h2>
            <p className="text-xs sm:text-sm text-white/60 mt-2 leading-relaxed max-w-md mx-auto">
              To protect everyone's privacy, full event photos are private. Take or upload a quick
              selfie to immediately unlock{" "}
              <span className="text-white font-semibold">only your photos</span>.
            </p>

            {/* Consent comes before the capture controls, and gates them. Asking
                afterwards would mean the camera had already opened — the affirmative
                action has to precede the processing, not validate it. */}
            <div className="mt-8 pt-6 border-t border-white/10 space-y-3 text-left max-w-md mx-auto">
              <ConsentCheckboxes
                purposes={FACE_SCAN_PURPOSES}
                value={consent}
                onChange={setConsent}
                tone="dark"
                idPrefix="face-scan"
              />
              <ConsentFootnote tone="dark" />
            </div>

            <div className="mt-8 flex flex-col sm:flex-row items-center justify-center gap-3">
              {/* Desktop / WebRTC Camera Button */}
              <button
                onClick={startCamera}
                disabled={!consentGiven}
                title={consentGiven ? undefined : "Tick the consent box to continue"}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl bg-white px-6 py-3.5 text-sm font-semibold text-black hover:bg-white/90 transition-all shadow-lg active:scale-95 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-white"
              >
                <Camera className="h-4 w-4" />
                Take a Selfie
              </button>

              {/* Native Mobile Camera Input */}
              <input
                ref={mobileCamRef}
                type="file"
                accept="image/*"
                capture="user"
                className="hidden"
                onChange={handleFileUpload}
              />

              {/* File Upload Input */}
              <input
                ref={fileInputRef}
                type="file"
                accept="image/*"
                className="hidden"
                onChange={handleFileUpload}
              />
              <button
                onClick={() => fileInputRef.current?.click()}
                disabled={!consentGiven}
                title={consentGiven ? undefined : "Tick the consent box to continue"}
                className="w-full sm:w-auto inline-flex items-center justify-center gap-2 rounded-xl border border-white/15 bg-white/5 px-6 py-3.5 text-sm font-medium text-white hover:bg-white/10 transition-all active:scale-95 cursor-pointer disabled:cursor-not-allowed disabled:opacity-40 disabled:hover:bg-white/5"
              >
                <Scan className="h-4 w-4 text-white/70" />
                Upload from Gallery
              </button>
            </div>
          </div>
        )}

        {/* State 2: Camera Capture Viewfinder */}
        {step === "camera" && (
          <div className="max-w-md mx-auto py-8 px-6 rounded-3xl border border-white/10 bg-black/80 text-center shadow-2xl">
            <div className="relative mx-auto w-64 h-64 rounded-full overflow-hidden border-2 border-indigo-500/50 shadow-inner bg-black mb-6">
              <video
                ref={videoRef}
                autoPlay
                playsInline
                muted
                className="w-full h-full object-cover mirror scale-x-[-1]"
              />
              <div className="absolute inset-0 border border-dashed border-white/30 rounded-full pointer-events-none" />
            </div>
            <p className="text-xs text-white/60 mb-6">
              Align your face inside the circle and click capture
            </p>

            <div className="flex items-center justify-center gap-3">
              <button
                onClick={() => {
                  if (videoStream) videoStream.getTracks().forEach((t) => t.stop());
                  setStep("locked");
                }}
                className="rounded-xl border border-white/15 px-4 py-2.5 text-xs text-white/70 hover:bg-white/10"
              >
                Cancel
              </button>
              <button
                onClick={capturePhotoFromCamera}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-500 hover:bg-indigo-600 px-6 py-2.5 text-xs font-semibold text-white shadow-lg active:scale-95 cursor-pointer"
              >
                <Camera className="h-4 w-4" />
                Capture & Search
              </button>
            </div>
          </div>
        )}

        {/* State 3: Searching & GPU Matching */}
        {step === "scanning" && (
          <div className="max-w-md mx-auto py-16 px-6 rounded-3xl border border-white/10 bg-white/[0.02] text-center shadow-2xl">
            <div className="relative mx-auto w-28 h-28 mb-6">
              {selfiePreview && (
                <img
                  src={selfiePreview}
                  alt="Selfie"
                  className="w-full h-full object-cover rounded-full border-2 border-indigo-500/50 shadow-md"
                />
              )}
              <div className="absolute inset-0 rounded-full border-2 border-indigo-400 animate-ping opacity-30" />
            </div>

            <div className="flex items-center justify-center gap-2 text-indigo-400 font-medium text-sm">
              <Loader2 className="h-4 w-4 animate-spin" />
              Scanning event gallery...
            </div>
            <p className="text-xs text-white/40 mt-2">
              Extracting 512 facial landmarks and searching across {albumInfo?.name || "event"}{" "}
              photos on serverless GPU
            </p>
          </div>
        )}

        {/* State 4: Unlocked Private Photos */}
        {step === "unlocked" && (
          <div className="space-y-6">
            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4 p-5 rounded-2xl border border-white/10 bg-white/[0.02]">
              <div>
                <div className="flex items-center gap-2">
                  <ShieldCheck className="h-4 w-4 text-emerald-400" />
                  <h3 className="text-base font-semibold text-white">
                    Your Photos in {albumInfo?.name || "This Event"}
                  </h3>
                  <span className="px-2 py-0.5 rounded-full text-[10px] font-semibold bg-emerald-500/10 text-emerald-300 border border-emerald-500/20">
                    {matchedPhotos.length} Photos Found
                  </span>
                </div>
                <p className="text-xs text-white/40 mt-1">
                  🔒 Private stream: Showing photos matching your face only. Full event browsing is
                  blocked for guest privacy.
                </p>
              </div>

              <div className="flex items-center gap-2 w-full sm:w-auto">
                <button
                  onClick={() => {
                    setMatchedPhotos([]);
                    setStep("locked");
                  }}
                  className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-medium text-white/80 hover:bg-white/10 cursor-pointer"
                >
                  <RefreshCw className="h-3.5 w-3.5" />
                  Scan Another Face
                </button>

                {matchedPhotos.length > 0 && (
                  <button
                    onClick={downloadAll}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white px-3.5 py-2 text-xs font-semibold text-black hover:bg-white/90 shadow-sm cursor-pointer"
                  >
                    <Download className="h-3.5 w-3.5" />
                    Download All ({matchedPhotos.length})
                  </button>
                )}
              </div>
            </div>

            {/* Photo Grid */}
            {matchedPhotos.length === 0 ? (
              <div className="py-20 text-center rounded-3xl border border-dashed border-white/10 bg-white/[0.01]">
                <ImageIcon className="h-10 w-10 text-white/20 mx-auto mb-3" />
                <h4 className="text-sm font-semibold text-white/70">No matching photos found</h4>
                <p className="text-xs text-white/40 mt-1 max-w-sm mx-auto">
                  We could not find your face in the photos for {albumInfo?.name || "this event"}.
                  The photographer may still be uploading photos.
                </p>
                <button
                  onClick={() => setStep("locked")}
                  className="mt-5 rounded-xl bg-white/10 hover:bg-white/15 px-4 py-2 text-xs text-white font-medium cursor-pointer"
                >
                  Try Another Selfie
                </button>
              </div>
            ) : (
              <div className="grid grid-cols-2 sm:grid-cols-3 md:grid-cols-4 gap-3">
                {matchedPhotos.map((p, idx) => (
                  <div
                    key={p.assetId || idx}
                    onClick={() => setSelectedPhoto(p)}
                    className="group relative aspect-square rounded-2xl overflow-hidden bg-white/5 border border-white/10 cursor-pointer hover:border-white/30 transition-all shadow-sm"
                  >
                    <img
                      src={p.thumbUrl ?? p.previewUrl ?? p.viewUrl}
                      alt={`Matched Photo ${idx + 1}`}
                      className="w-full h-full object-cover transition-transform duration-300 group-hover:scale-105"
                      loading="lazy"
                      decoding="async"
                    />
                    <div className="absolute inset-0 bg-gradient-to-t from-black/70 via-transparent to-transparent opacity-0 group-hover:opacity-100 transition-opacity flex items-end justify-between p-3">
                      <span className="text-[10px] text-white/80 font-mono">
                        {p.similarity}% Match
                      </span>
                      <a
                        href={p.viewUrl}
                        download={`event_photo_${idx + 1}.jpg`}
                        onClick={(e) => e.stopPropagation()}
                        className="p-1.5 rounded-lg bg-white/20 hover:bg-white text-white hover:text-black transition-colors"
                      >
                        <Download className="h-3 w-3" />
                      </a>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>
        )}

        {/* Lightbox Preview Modal */}
        {selectedPhoto && (
          <div
            onClick={() => setSelectedPhoto(null)}
            className="fixed inset-0 z-50 bg-black/90 backdrop-blur-md flex items-center justify-center p-4"
          >
            <div
              onClick={(e) => e.stopPropagation()}
              className="relative max-w-4xl max-h-[90vh] flex flex-col items-center"
            >
              <img
                src={selectedPhoto.previewUrl ?? selectedPhoto.viewUrl}
                alt="Selected photo"
                className="max-h-[80vh] w-auto rounded-2xl object-contain shadow-2xl border border-white/10"
              />
              <div className="mt-4 flex items-center gap-3">
                <a
                  href={selectedPhoto.viewUrl}
                  download="my_event_photo_highres.jpg"
                  className="inline-flex items-center gap-2 rounded-xl bg-white px-5 py-2.5 text-xs font-semibold text-black hover:bg-white/90 shadow-md"
                >
                  <Download className="h-4 w-4" />
                  Download Full-Resolution
                </a>
                <button
                  onClick={() => setSelectedPhoto(null)}
                  className="rounded-xl border border-white/20 bg-white/10 px-4 py-2.5 text-xs text-white hover:bg-white/20 cursor-pointer"
                >
                  Close
                </button>
              </div>
            </div>
          </div>
        )}
      </main>
    </div>
  );
}
