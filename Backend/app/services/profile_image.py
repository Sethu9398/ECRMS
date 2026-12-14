import cloudinary
import cloudinary.uploader
import app.core.cloudinary_config

from fastapi import UploadFile, HTTPException


async def upload_profile_image(file: UploadFile, user_id: str):

    try:
        file_content = await file.read()

        if not file_content:
            raise HTTPException(status_code=400, detail="Uploaded image is empty")

        result = cloudinary.uploader.upload(
            file_content,
            resource_type="image",
            asset_folder="ECRMS/profile_image",
            public_id=str(user_id),
            overwrite=True,
            unique_filename=False,
        )

        print("PROFILE IMAGE PUBLIC ID:", result["public_id"])

        return {
            "public_id": result["public_id"],
            "secure_url": result["secure_url"],
            "format": result.get("format"),
            "bytes": result["bytes"],
        }

    except HTTPException:
        raise

    except Exception as e:
        print("PROFILE IMAGE UPLOAD ERROR:", repr(e))

        raise HTTPException(
            status_code=500, detail="Profile image upload failed"
        ) from e

    finally:
        await file.close()


def delete_profile_image(public_id: str):

    try:
        result = cloudinary.uploader.destroy(public_id, resource_type="image")

        if result.get("result") != "ok":
            raise HTTPException(
                status_code=400, detail="Unable to delete profile image from Cloudinary"
            )

        return True

    except HTTPException:
        raise

    except Exception as e:
        print("PROFILE IMAGE DELETE ERROR:", repr(e))

        raise HTTPException(
            status_code=500, detail="Profile image deletion failed"
        ) from e
