import pygame
import numpy as np
from moviepy import VideoClip, AudioFileClip
from audio_analyzer import AudioAnalyzer
import math

class OfflineRenderer:
    def __init__(self, analyzer: AudioAnalyzer, width=1280, height=720, fps=60, project=None):
        self.analyzer = analyzer
        self.width = width
        self.height = height
        self.fps = fps
        self.project = project
        self.surface = pygame.Surface((width, height))
        self.font = pygame.font.SysFont("Arial", 40)
        self.title_font = pygame.font.SysFont("Arial", 60, bold=True)
        self.lyrics_font = pygame.font.SysFont("Arial", 45, italic=True)
        
        # Try to load album art if we have a project
        self.album_art = None
        if project and project['metadata'].get('hasAlbumArt'):
            # Assumption: cover.jpg or cover.png exists in analyzer's folder
            folder = os.path.dirname(analyzer.audio_path)
            for ext in ['.jpg', '.png', '.jpeg']:
                art_path = os.path.join(folder, "cover" + ext)
                if os.path.exists(art_path):
                    self.album_art = pygame.image.load(art_path)
                    print(f"Loaded album art from {art_path}")
                    break# Success

    def make_frame(self, t):
        self.surface.fill((10, 10, 20)) # Darker, deeper blue
        
        # Add a subtle background pulse
        pulse = abs(math.sin(t * 2)) * 10
        pygame.draw.circle(self.surface, (15, 15, 30), (self.width//2, self.height//2), 800 + pulse)
        
        # Get spectrum for this exact moment
        spectrum = self.analyzer.get_spectrum(t)
        
        if spectrum is not None and len(spectrum) > 0:
            center_x, center_y = self.width // 2, self.height // 2
            radius = 180 # Adjusted for 1080p
            
            num_bars = len(spectrum)
            angle_step = 360 / num_bars
            
            for i, val in enumerate(spectrum):
                # Scale for 1080p
                bar_height = val * 400
                if bar_height < 3: bar_height = 3
                
                angle = i * angle_step
                rad_angle = np.radians(angle)
                
                start_x = center_x + math.cos(rad_angle) * radius
                start_y = center_y + math.sin(rad_angle) * radius
                
                end_x = center_x + math.cos(rad_angle) * (radius + bar_height)
                end_y = center_y + math.sin(rad_angle) * (radius + bar_height)
                
                # Draw GLOW lines (slightly wider and more transparent)
                glow_color = pygame.Color(0)
                glow_color.hsla = (hue, 100, 50, 30) # Low alpha for glow
                pygame.draw.line(self.surface, glow_color, (start_x, start_y), (end_x, end_y), 15)
                
                # Draw core line
                core_color = pygame.Color(0)
                core_color.hsla = (hue, 100, 70, 100)
                pygame.draw.line(self.surface, core_color, (start_x, start_y), (end_x, end_y), 5)

        # Draw Metadata & Lyrics
        if self.project:
            self.draw_overlay(t)

        # Convert Pygame surface to numpy array for MoviePy
        array = pygame.surfarray.array3d(self.surface)
        return array.swapaxes(0, 1)

    def draw_overlay(self, t):
        metadata = self.project['metadata']
        
        # 1. Draw "Glass" Card for Metadata
        card_w, card_h = 500, 180
        card_x, card_y = 50, self.height - card_h - 50
        
        # Simple semi-transparent rect (emulating glass)
        glass_surface = pygame.Surface((card_w, card_h), pygame.SRCALPHA)
        pygame.draw.rect(glass_surface, (255, 255, 255, 20), (0, 0, card_w, card_h), border_radius=20)
        pygame.draw.rect(glass_surface, (255, 255, 255, 40), (0, 0, card_w, card_h), width=2, border_radius=20)
        self.surface.blit(glass_surface, (card_x, card_y))

        # 2. Draw Album Art
        if self.album_art:
            art_size = 140
            art_scaled = pygame.transform.smoothscale(self.album_art, (art_size, art_size))
            # Clip art to rounded corners would be complex, let's just blit with padding
            self.surface.blit(art_scaled, (card_x + 20, card_y + 20))
            
            # Text next to art
            title_text = self.title_font.render(metadata['title'], True, (255, 255, 255))
            artist_text = self.font.render(metadata['artist'].upper(), True, (255, 215, 0)) # Gold like web
            self.surface.blit(artist_text, (card_x + art_size + 40, card_y + 40))
            self.surface.blit(title_text, (card_x + art_size + 40, card_y + 85))
        else:
            title_text = self.title_font.render(metadata['title'], True, (255, 255, 255))
            artist_text = self.font.render(metadata['artist'].upper(), True, (255, 215, 0))
            self.surface.blit(artist_text, (card_x + 40, card_y + 40))
            self.surface.blit(title_text, (card_x + 40, card_y + 85))

        # 2. Draw Lyrics (Centered at the top)
        if self.project.get('lyrics'):
            current_lyric = ""
            for line in self.project['lyrics']:
                if line['startTime'] <= t <= line['endTime']:
                    current_lyric = line['text']
                    break
            
            if current_lyric:
                # Add a faint dark band for lyrics readability
                lyric_bg = pygame.Surface((self.width, 140), pygame.SRCALPHA)
                lyric_bg.fill((0, 0, 0, 100))
                self.surface.blit(lyric_bg, (0, 40))

                lyric_surface = self.lyrics_font.render(current_lyric, True, (255, 255, 255))
                lyric_rect = lyric_surface.get_rect(center=(self.width//2, 110))
                self.surface.blit(lyric_surface, lyric_rect)



    def render(self, output_filename="output.mp4"):
        print(f"Starting render of {int(self.analyzer.duration)}s video...")
        print(f"Target Resolution: {self.width}x{self.height}")
        duration = self.analyzer.duration
        
        try:
            # Create audio clip
            print("Loading audio clip...")
            audio_clip = AudioFileClip(self.analyzer.audio_path)
            
            # Create video clip
            print("Creating video animation...")
            animation = VideoClip(self.make_frame, duration=duration)
            
            # Compatibility check for MoviePy 1.x vs 2.x
            print("Merging audio and video...")
            if hasattr(animation, 'with_audio'):
                animation = animation.with_audio(audio_clip)
            else:
                animation = animation.set_audio(audio_clip)
            
            # Write file
            print(f"Writing video file to {output_filename}...")
            # OPTIMIZATION: Use multiple CPU threads and faster encoding preset
            animation.write_videofile(
                output_filename,
                fps=self.fps,
                codec='libx264',
                audio_codec='aac',
                bitrate="20000k",
                threads=8, # Use more CPU cores
                preset='medium' # 'medium' is a good balance between speed and quality
            )
            print("Render complete!")

        except Exception as e:
            print(f"Error in OfflineRenderer.render: {e}")
            raise e

