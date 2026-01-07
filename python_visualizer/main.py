
import pygame
import time
import math
import numpy as np
import sys
import os
import tkinter as tk
from tkinter import filedialog
from audio_analyzer import AudioAnalyzer
from renderer import OfflineRenderer

# Initialize Pygame
pygame.init()

# Constants
WIDTH, HEIGHT = 1280, 720
FPS = 60
BACKGROUND_COLOR = (10, 10, 15)
ACCENT_COLOR = (0, 255, 200)

class VisualizerApp:
    def __init__(self):
        self.screen = pygame.display.set_mode((WIDTH, HEIGHT), pygame.RESIZABLE)
        pygame.display.set_caption("Python Music Visualizer Pro")
        self.clock = pygame.time.Clock()
        self.running = True
        self.analyzer = AudioAnalyzer()
        self.audio_path = None
        self.is_playing = False
        self.start_time = 0
        self.project_data = None
        self.album_art = None
        
        # Fonts
        self.font = pygame.font.SysFont("Arial", 24)
        self.title_font = pygame.font.SysFont("Arial", 32, bold=True)
        self.lyrics_font = pygame.font.SysFont("Arial", 28, italic=True)

    def run(self):
        while self.running:
            self.handle_events()
            self.update()
            self.draw()
            self.clock.tick(FPS)
        pygame.quit()
        sys.exit()

    def handle_events(self):
        for event in pygame.event.get():
            if event.type == pygame.QUIT:
                self.running = False
            elif event.type == pygame.KEYDOWN:
                if event.key == pygame.K_f:
                    self.toggle_fullscreen()
                elif event.key == pygame.K_o:
                    self.open_file()
                elif event.key == pygame.K_SPACE:
                    self.toggle_playback()
                elif event.key == pygame.K_r:
                    self.start_render()
                elif event.key == pygame.K_p:
                    self.open_project()

    def toggle_fullscreen(self):
        # Implementation for toggling fullscreen
        pass

    def open_project(self):
        root = tk.Tk()
        root.withdraw()
        file_path = filedialog.askopenfilename(
            title="Select Web Project JSON",
            filetypes=[("Project JSON", "*.json")]
        )
        if file_path:
            self.load_project(file_path)
        root.destroy()

    def load_project(self, path):
        import json
        try:
            with open(path, 'r', encoding='utf-8') as f:
                data = json.load(f)
            
            self.project_data = data
            # Assume song is in the same folder as the project, or provided by previous load
            # For now, we'll try to find the audio file based on songName
            folder = os.path.dirname(path)
            audio_path = os.path.join(folder, data['songName'])
            
            if os.path.exists(audio_path):
                self.load_audio(audio_path)
                print(f"Project Loaded: {data['metadata']['title']}")
                
                # Try to load album art
                for ext in ['.jpg', '.png', '.jpeg']:
                    art_path = os.path.join(folder, "cover" + ext)
                    if os.path.exists(art_path):
                        self.album_art = pygame.image.load(art_path)
                        break
            else:
                print(f"Audio file not found at {audio_path}. Please load audio manually or put it next to JSON.")
                # Fallback: still load metadata, but don't play yet
                self.is_playing = False
        except Exception as e:
            print(f"Error loading project: {e}")

    def load_audio(self, path):
        self.audio_path = path
        self.analyzer.load_track(path)
        pygame.mixer.music.load(path)
        pygame.mixer.music.play()
        self.is_playing = True
        self.start_time = time.time()

    def toggle_playback(self):
        if self.is_playing:
            pygame.mixer.music.pause()
            self.is_playing = False
        else:
            pygame.mixer.music.unpause()
            self.is_playing = True

    def update(self):
        pass

    def start_render(self):
        if not self.audio_path:
            print("No audio loaded!")
            return
            
        # Pause playback
        if self.is_playing:
            self.toggle_playback()
            
        print("Initializing Renderer...")
        # Draw a "Rendering..." message
        self.screen.fill((0,0,0))
        text = self.font.render(f"Rendering {os.path.basename(self.audio_path)}...", True, (255, 255, 255))
        self.screen.blit(text, (50, 50))
        msg = self.font.render("Check the console for progress. The app will freeze until done.", True, (150, 150, 150))
        self.screen.blit(msg, (50, 100))
        pygame.display.flip()
        
        try:
            # OPTIMIZATION: Pre-compute the entire audio spectrum before rendering
            self.analyzer.pre_compute_stft()
            
            # Pass project data to renderer if available
            project = getattr(self, 'project_data', None)
            renderer = OfflineRenderer(self.analyzer, project=project)
            output_file = os.path.splitext(self.audio_path)[0] + "_render.mp4"
            renderer.render(output_file)
            
            # Done
            self.screen.fill((0,40,0))
            text = self.font.render("Render Complete!", True, (255, 255, 255))
            self.screen.blit(text, (WIDTH//2 - 100, HEIGHT//2))
            pygame.display.flip()
            time.sleep(2)
        except Exception as e:
            print(f"RENDER ERROR: {e}")
            with open("error_log.txt", "a") as f:
                import traceback
                f.write(f"\n--- Render Error at {time.ctime()} ---\n")
                f.write(traceback.format_exc())
            
            self.screen.fill((40,0,0))
            text = self.font.render("Render Failed! Check console/error_log.txt", True, (255, 100, 100))
            self.screen.blit(text, (50, HEIGHT//2))
            pygame.display.flip()
            time.sleep(3)

    def draw(self):
        self.screen.fill(BACKGROUND_COLOR)
        
        # Background pulse
        t = (pygame.mixer.music.get_pos() / 1000.0) if self.is_playing else 0
        pulse = abs(math.sin(t * 2)) * 5
        pygame.draw.circle(self.screen, (20, 20, 35), (WIDTH//2, HEIGHT//2), 300 + pulse)

        if not self.is_playing and not self.project_data:
            # Draw idle text
            hint_text = self.font.render("Press 'O' Open Audio | 'P' Load Web Project | 'R' Render Video", True, (150, 150, 150))
            text_rect = hint_text.get_rect(center=(WIDTH//2, HEIGHT//2))
            self.screen.blit(hint_text, text_rect)
        else:
            # Draw visualization using AudioAnalyzer
            current_time = pygame.mixer.music.get_pos() / 1000.0
            spectrum = self.analyzer.get_spectrum(current_time)
            
            if spectrum is not None and len(spectrum) > 0:
                center_x, center_y = WIDTH // 2, HEIGHT // 2
                radius = 120
                
                # Draw circular spectrum
                num_bars = len(spectrum)
                angle_step = 360 / num_bars
                
                for i, val in enumerate(spectrum):
                    bar_height = val * 150
                    if bar_height < 2: bar_height = 2
                    angle = i * angle_step
                    rad_angle = np.radians(angle)
                    
                    start_x = center_x + math.cos(rad_angle) * radius
                    start_y = center_y + math.sin(rad_angle) * radius
                    end_x = center_x + math.cos(rad_angle) * (radius + bar_height)
                    end_y = center_y + math.sin(rad_angle) * (radius + bar_height)
                    
                    hue = (i / num_bars) * 360
                    
                    # Glow
                    glow_color = pygame.Color(0)
                    glow_color.hsla = (hue, 100, 50, 20)
                    pygame.draw.line(self.screen, glow_color, (start_x, start_y), (end_x, end_y), 10)
                    
                    # Core
                    color = pygame.Color(0)
                    color.hsla = (hue, 100, 70, 100)
                    pygame.draw.line(self.screen, color, (start_x, start_y), (end_x, end_y), 3)

        # UI Overlays (Project Info & Lyrics)
        if self.project_data:
            self.draw_overlay(t)

        # FPS
        fps_text = self.font.render(f"FPS: {int(self.clock.get_fps())}", True, (255, 255, 255))
        self.screen.blit(fps_text, (10, 10))

        pygame.display.flip()

    def draw_overlay(self, t):
        metadata = self.project_data['metadata']
        
        # 1. Glass Card
        card_w, card_h = 400, 140
        card_x, card_y = 30, HEIGHT - card_h - 30
        glass = pygame.Surface((card_w, card_h), pygame.SRCALPHA)
        pygame.draw.rect(glass, (255, 255, 255, 30), (0, 0, card_w, card_h), border_radius=15)
        pygame.draw.rect(glass, (255, 255, 255, 60), (0, 0, card_w, card_h), width=1, border_radius=15)
        self.screen.blit(glass, (card_x, card_y))

        # 2. Art & Meta
        text_x = card_x + 20
        if self.album_art:
            art_size = 100
            art_scaled = pygame.transform.smoothscale(self.album_art, (art_size, art_size))
            self.screen.blit(art_scaled, (card_x + 20, card_y + 20))
            text_x += art_size + 20
            
        artist_text = self.font.render(metadata['artist'].upper(), True, (255, 215, 0))
        title_text = self.title_font.render(metadata['title'], True, (255, 255, 255))
        self.screen.blit(artist_text, (text_x, card_y + 30))
        self.screen.blit(title_text, (text_x, card_y + 65))

        # 3. Lyrics
        if self.project_data.get('lyrics'):
            for line in self.project_data['lyrics']:
                if line['startTime'] <= t <= line['endTime']:
                    lyric_surface = self.lyrics_font.render(line['text'], True, (255, 255, 255))
                    lyric_rect = lyric_surface.get_rect(center=(WIDTH//2, 80))
                    # Shadow
                    shadow = self.lyrics_font.render(line['text'], True, (0, 0, 0))
                    self.screen.blit(shadow, (lyric_rect.x + 2, lyric_rect.y + 2))
                    self.screen.blit(lyric_surface, lyric_rect)
                    break


if __name__ == "__main__":
    import argparse
    parser = argparse.ArgumentParser(description="Python Music Visualizer Pro")
    parser.add_argument("--render", type=str, help="Path to project JSON for headless rendering")
    args = parser.parse_args()

    app = VisualizerApp()
    
    if args.render:
        print(f"HEADLESS RENDER MODE: Loading {args.render}")
        app.load_project(args.render)
        app.start_render()
    else:
        app.run()
