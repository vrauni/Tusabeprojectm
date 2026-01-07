"""
Browser-based video recorder using Playwright
Captures the web visualizer with all metadata, lyrics, and Butterchurn effects
"""

import os
import json
import time
import subprocess
from playwright.sync_api import sync_playwright, TimeoutError as PlaywrightTimeout


class BrowserRecorder:
    def __init__(self, project_json_path, output_path=None, duration=None, width=1920, height=1080):
        """
        Initialize the browser recorder
        
        Args:
            project_json_path: Path to the project JSON file
            output_path: Output video path (optional, will auto-generate if None)
            duration: Duration to record in seconds (None = full song)
            width: Video width (default 1920)
            height: Video height (default 1080)
        """
        self.project_json_path = project_json_path
        self.duration = duration
        self.width = width
        self.height = height
        
        # Load project data
        with open(project_json_path, 'r', encoding='utf-8') as f:
            self.project_data = json.load(f)
        
        # Determine output path
        if output_path is None:
            job_dir = os.path.dirname(project_json_path)
            song_name = self.project_data.get('songName', 'output').split('.')[0]
            self.output_path = os.path.join(job_dir, f"{song_name}_rendered.mp4")
        else:
            self.output_path = output_path
        
        # Get audio path
        job_dir = os.path.dirname(project_json_path)
        self.audio_path = os.path.join(job_dir, self.project_data['songName'])
        
        print(f"Browser Recorder initialized:")
        print(f"  Project: {project_json_path}")
        print(f"  Audio: {self.audio_path}")
        print(f"  Output: {self.output_path}")
        print(f"  Duration: {duration}s" if duration else "  Duration: Full song")
        print(f"  Resolution: {width}x{height}")

    def record(self):
        """
        Record the visualizer using Playwright browser automation
        """
        print("\n=== Starting Browser Recording ===\n")
        
        with sync_playwright() as p:
            # Launch browser
            print("Launching Chromium browser...")
            browser = p.chromium.launch(
                headless=True,  # Run without GUI
                args=[
                    '--disable-blink-features=AutomationControlled',
                    '--disable-dev-shm-usage',
                    '--no-sandbox',
                    '--disable-setuid-sandbox',
                ]
            )
            
            # Create context with video recording
            print(f"Creating browser context ({self.width}x{self.height})...")
            context = browser.new_context(
                viewport={'width': self.width, 'height': self.height},
                record_video_dir=os.path.dirname(self.project_json_path),
                record_video_size={'width': self.width, 'height': self.height}
            )
            
            # Create page
            page = context.new_page()
            
            try:
                # Navigate to visualizer
                print("Loading visualizer at http://localhost:3000...")
                page.goto('http://localhost:3000', wait_until='networkidle', timeout=30000)
                
                # Wait for canvas to be ready
                print("Waiting for visualizer to initialize...")
                page.wait_for_selector('#canvas', timeout=10000)
                time.sleep(2)  # Extra time for Butterchurn to initialize
                
                # Inject project data into page
                print("Injecting project data...")
                page.evaluate(f"""
                    window.__PROJECT_DATA__ = {json.dumps(self.project_data)};
                    window.__AUTOPLAY__ = true;
                    window.__DURATION__ = {self.duration if self.duration else 'null'};
                """)
                
                # Trigger file load programmatically
                print("Loading audio file into visualizer...")
                audio_file_b64 = self._get_audio_base64()
                
                page.evaluate(f"""
                    (async () => {{
                        const projectData = window.__PROJECT_DATA__;
                        
                        // Convert base64 to blob
                        const audioData = atob('{audio_file_b64}');
                        const audioArray = new Uint8Array(audioData.length);
                        for (let i = 0; i < audioData.length; i++) {{
                            audioArray[i] = audioData.charCodeAt(i);
                        }}
                        const audioBlob = new Blob([audioArray], {{ type: 'audio/mpeg' }});
                        const audioFile = new File([audioBlob], projectData.songName, {{ type: 'audio/mpeg' }});
                        
                        // Trigger file upload
                        const dataTransfer = new DataTransfer();
                        dataTransfer.items.add(audioFile);
                        const audioInput = document.getElementById('audioFile');
                        audioInput.files = dataTransfer.files;
                        
                        // Dispatch change event
                        const event = new Event('change', {{ bubbles: true }});
                        audioInput.dispatchEvent(event);
                        
                        // Wait for metadata editor to appear
                        await new Promise(resolve => setTimeout(resolve, 1000));
                        
                        // Apply metadata from project
                        document.getElementById('editTitle').value = projectData.metadata.title;
                        document.getElementById('editArtist').value = projectData.metadata.artist;
                        
                        // Load cover if available
                        if (projectData.coverBase64) {{
                            const coverImg = document.getElementById('coverPreviewImg');
                            coverImg.src = projectData.coverBase64;
                            coverImg.style.display = 'block';
                            document.getElementById('coverPreviewPlaceholder').style.display = 'none';
                        }}
                        
                        // Load lyrics if available
                        if (projectData.lrcContent) {{
                            window.lrcContent = projectData.lrcContent;
                        }}
                        
                        // Click save to apply metadata
                        document.getElementById('saveMetadata').click();
                        
                        // Wait for audio to be ready
                        await new Promise(resolve => setTimeout(resolve, 1500));
                        
                        // Start playback
                        document.getElementById('playPauseBtn').click();
                        
                        console.log('Playback started!');
                    }})();
                """)
                
                # Wait for playback to complete
                record_duration = self.duration if self.duration else self._get_audio_duration()
                print(f"\nRecording for {record_duration} seconds...")
                print("Progress: ", end='', flush=True)
                
                # Show progress
                for i in range(int(record_duration)):
                    time.sleep(1)
                    if (i + 1) % 5 == 0 or i == int(record_duration) - 1:
                        print(f"{i + 1}s ", end='', flush=True)
                
                print("\n\nRecording complete! Processing video...")
                
            except PlaywrightTimeout as e:
                print(f"\nTimeout error: {e}")
                print("Make sure the web server is running on http://localhost:3000")
                raise
            except Exception as e:
                print(f"\nError during recording: {e}")
                raise
            finally:
                # Close page and context to finalize video
                page.close()
                context.close()
                browser.close()
        
        # Get the recorded video path
        video_files = [f for f in os.listdir(os.path.dirname(self.project_json_path)) 
                      if f.endswith('.webm')]
        if not video_files:
            raise Exception("Video recording failed - no .webm file found")
        
        temp_video = os.path.join(os.path.dirname(self.project_json_path), video_files[-1])
        
        # Combine with audio using FFmpeg
        self._merge_audio(temp_video)
        
        # Clean up temp video
        try:
            os.remove(temp_video)
        except:
            pass
        
        print(f"\n=== Recording Complete ===")
        print(f"Output saved to: {self.output_path}")
        return self.output_path

    def _get_audio_base64(self):
        """Read audio file and convert to base64"""
        import base64
        with open(self.audio_path, 'rb') as f:
            return base64.b64encode(f.read()).decode('utf-8')

    def _get_audio_duration(self):
        """Get audio duration using FFprobe"""
        try:
            cmd = [
                'ffprobe',
                '-v', 'error',
                '-show_entries', 'format=duration',
                '-of', 'default=noprint_wrappers=1:nokey=1',
                self.audio_path
            ]
            result = subprocess.run(cmd, capture_output=True, text=True, timeout=10)
            return float(result.stdout.strip())
        except:
            # Fallback: assume 3 minutes if ffprobe fails
            return 180

    def _merge_audio(self, video_path):
        """Merge the recorded video with the original audio using FFmpeg"""
        print("\nMerging audio with video using FFmpeg...")
        
        # Trim audio if duration is specified
        if self.duration:
            audio_filter = f"-t {self.duration}"
        else:
            audio_filter = ""
        
        cmd = [
            'ffmpeg',
            '-i', video_path,
            '-i', self.audio_path,
            '-map', '0:v:0',
            '-map', '1:a:0',
            '-c:v', 'libx264',
            '-preset', 'medium',
            '-crf', '18',  # High quality
            '-c:a', 'aac',
            '-b:a', '320k',  # High quality audio
            '-shortest',  # Stop at shortest stream
            '-y',  # Overwrite output
            self.output_path
        ]
        
        if self.duration:
            cmd.insert(1, '-t')
            cmd.insert(2, str(self.duration))
        
        try:
            subprocess.run(cmd, check=True, capture_output=True)
            print("✓ Audio merged successfully")
        except subprocess.CalledProcessError as e:
            print(f"FFmpeg error: {e.stderr.decode()}")
            raise Exception("Failed to merge audio with video")


if __name__ == "__main__":
    # Test the recorder
    import sys
    if len(sys.argv) < 2:
        print("Usage: python browser_recorder.py <project_json_path> [duration_seconds]")
        sys.exit(1)
    
    project_path = sys.argv[1]
    duration = int(sys.argv[2]) if len(sys.argv) > 2 else None
    
    recorder = BrowserRecorder(project_path, duration=duration)
    recorder.record()
