import os
import json
import base64
import subprocess
import time
from flask import Flask, request, jsonify
from flask_cors import CORS

app = Flask(__name__)
CORS(app)

# Configuration
RENDER_DIR = os.path.join(os.getcwd(), "render_queue")
os.makedirs(RENDER_DIR, exist_ok=True)

@app.route('/health', methods=['GET'])
def health():
    return jsonify({"status": "ok", "message": "Bridge server is running"})

@app.route('/render', methods=['POST'])
def render():
    try:
        data = request.json
        project_name = data.get("songName", "render").split('.')[0]
        timestamp = int(time.time())
        job_dir = os.path.join(RENDER_DIR, f"{project_name}_{timestamp}")
        os.makedirs(job_dir, exist_ok=True)

        # 1. Save Project JSON
        project_path = os.path.join(job_dir, "project.json")
        with open(project_path, 'w', encoding='utf-8') as f:
            json.dump(data, f, indent=4)

        # 2. Save Audio File (if provided as base64)
        if "audioBase64" in data:
            audio_path = os.path.join(job_dir, data["songName"])
            audio_data = base64.b64decode(data["audioBase64"].split(",")[1])
            with open(audio_path, 'wb') as f:
                f.write(audio_data)
        
        # 3. Save Cover Image (if provided as base64)
        if "coverBase64" in data and data["coverBase64"]:
            ext = "jpg" # default
            if "image/png" in data["coverBase64"]: ext = "png"
            cover_path = os.path.join(job_dir, f"cover.{ext}")
            cover_data = base64.b64decode(data["coverBase64"].split(",")[1])
            with open(cover_path, 'wb') as f:
                f.write(cover_data)

        # 4. Trigger Browser-Based Render
        try:
            from browser_recorder import BrowserRecorder
            
            # Use 10 second test duration (configurable)
            test_duration = data.get("duration", 10)  # Default to 10 seconds for testing
            
            print(f"Starting browser recording ({test_duration}s)...")
            recorder = BrowserRecorder(
                project_json_path=project_path,
                duration=test_duration,
                width=1920,  # 1080p
                height=1080
            )
            
            # Run in background thread to not block the response
            import threading
            def record_task():
                try:
                    recorder.record()
                    print("Recording completed successfully!")
                except Exception as e:
                    print(f"Recording failed: {e}")
            
            thread = threading.Thread(target=record_task, daemon=True)
            thread.start()
            
        except ImportError as e:
            print(f"Failed to import BrowserRecorder: {e}")
            print("Falling back to old renderer...")
            # Fallback to old system
            import sys
            python_exe = sys.executable
            main_py = os.path.abspath("main.py")
            subprocess.Popen([python_exe, main_py, "--render", project_path])

        return jsonify({
            "status": "started",
            "message": "Render job started successfully",
            "job_id": f"{project_name}_{timestamp}"
        })

    except Exception as e:
        print(f"Error in /render: {e}")
        return jsonify({"status": "error", "message": str(e)}), 500

if __name__ == '__main__':
    print("Python Bridge Server starting on http://localhost:5000")
    app.run(port=5000, debug=True)
