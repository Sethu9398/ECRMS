import os
import cloudinary

from dotenv import load_dotenv
from pathlib import Path

BASE_DIR = Path(__file__).resolve().parents[2]
load_dotenv(BASE_DIR / ".env")

cloudinary.config(
    cloud_name=os.getenv("CLOUDINARY_CLOUD_NAME","dbvfdkccc"),
    api_key=os.getenv("CLOUDINARY_API_KEY","213224312657169"),
    api_secret=os.getenv("CLOUDINARY_API_SECRET","ybkFKZHE8GEoc3DZJFB7e_AEGj8"),
    secure=True
)