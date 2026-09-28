"""
Ryzion AI Face Scan & Recognition Worker
Deployable on Modal.com Serverless GPU (NVIDIA T4 / L4)
"""

import os
import io
import base64
import modal

app = modal.App("ryzion-face-worker")

def download_models():
    """Pre-downloads and bakes the InsightFace models into the image."""
    import insightface
    app = insightface.app.FaceAnalysis(name='buffalo_l', root='/root/.insightface')
    app.prepare(ctx_id=-1, det_size=(640, 640))

# Define Python 3.11 container image with OpenGL system dependencies
face_image = (
    modal.Image.debian_slim(python_version="3.11")
    .apt_install("libgl1", "libglib2.0-0")
    .pip_install(
        "fastapi[standard]",
        "numpy",
        "pillow",
        "opencv-python-headless",
        "requests",
        "insightface",
        "onnxruntime-gpu"
    )
    .run_function(download_models)
)

@app.cls(
    image=face_image,
    gpu="T4",
    scaledown_window=120
)
class FaceAnalysisWorker:
    @modal.enter()
    def setup(self):
        import insightface
        from insightface.app import FaceAnalysis
        print("⏳ Loading InsightFace Buffalo_l model...")
        self.face_app = FaceAnalysis(
            name='buffalo_l',
            root='/root/.insightface',
            providers=['CUDAExecutionProvider', 'CPUExecutionProvider']
        )
        self.face_app.prepare(ctx_id=0, det_size=(640, 640))
        print("✅ Model loaded successfully on GPU!")

    @modal.fastapi_endpoint(method="POST")
    def extract_selfie(self, payload: dict):
        """
        Extracts a single 512-D normalized vector from a guest's selfie.
        Input: { "image_base64": "..." }
        Output: { "success": True, "embedding": [...], "confidence": 0.99 }
        """
        import cv2
        import numpy as np
        from PIL import Image

        try:
            img_b64 = payload.get("image_base64", "")
            if not img_b64:
                return {"success": False, "error": "EMPTY_IMAGE", "message": "No image data provided."}

            if "," in img_b64:
                img_b64 = img_b64.split(",")[1]
            
            img_bytes = base64.b64decode(img_b64)
            pil_img = Image.open(io.BytesIO(img_bytes)).convert("RGB")
            img_cv = cv2.cvtColor(np.array(pil_img), cv2.COLOR_RGB2BGR)

            faces = self.face_app.get(img_cv)
            if not faces:
                return {"success": False, "error": "NO_FACE_DETECTED", "message": "No face found in image."}

            # Pick the most prominent / largest face in the selfie
            main_face = max(faces, key=lambda f: (f.bbox[2] - f.bbox[0]) * (f.bbox[3] - f.bbox[1]))

            return {
                "success": True,
                "embedding": main_face.normed_embedding.tolist(),
                "confidence": float(main_face.det_score),
                "bbox": [int(x) for x in main_face.bbox]
            }
        except Exception as e:
            return {"success": False, "error": str(e)}

    @modal.fastapi_endpoint(method="POST")
    def index_batch(self, payload: dict):
        """
        Batch indexes photos from Cloudflare CDN URLs.
        Input: {
            "photos": [
                { "asset_id": "...", "url": "https://cdn.ryzion.com/..." }
            ]
        }
        Output: { "success": True, "faces": [...] }
        """
        import cv2
        import numpy as np
        from PIL import Image
        import requests

        photos = payload.get("photos", [])
        extracted_faces = []

        for p in photos:
            asset_id = p.get("asset_id")
            img_url = p.get("url")

            try:
                res = requests.get(img_url, timeout=10)
                if res.status_code != 200:
                    continue
                
                pil_img = Image.open(io.BytesIO(res.content)).convert("RGB")
                img_cv = cv2.cvtColor(np.array(pil_img), cv2.COLOR_RGB2BGR)
                faces = self.face_app.get(img_cv)

                for f in faces:
                    bbox_obj = {
                        "x": int(f.bbox[0]),
                        "y": int(f.bbox[1]),
                        "width": int(f.bbox[2] - f.bbox[0]),
                        "height": int(f.bbox[3] - f.bbox[1])
                    }
                    extracted_faces.append({
                        "asset_id": asset_id,
                        "bounding_box": bbox_obj,
                        "embedding": f.normed_embedding.tolist(),
                        "confidence": float(f.det_score)
                    })
            except Exception as ex:
                print(f"Error processing asset {asset_id}: {ex}")

        return {
            "success": True,
            "photos_processed": len(photos),
            "faces": extracted_faces
        }
