import cloudinary
import cloudinary.uploader
import app.core.cloudinary_config

from fastapi import UploadFile, HTTPException


async def upload_file(file: UploadFile):

    try:
        file_content = await file.read()

        if not file_content:
            raise HTTPException(
                status_code=400,
                detail="Uploaded file is empty"
            )

        result = cloudinary.uploader.upload(
            file_content,
            resource_type="auto",
            folder="ECRMS/attachments",
            public_id=None,
            use_filename=True,
            unique_filename=True
        )

        return {
            "public_id": result["public_id"],
            "secure_url": result["secure_url"],
            "resource_type": result["resource_type"],
            "format": result.get("format"),
            "bytes": result["bytes"]
        }

    except HTTPException:
        raise

    except Exception as e:
        print("CLOUDINARY UPLOAD ERROR:", repr(e))

        raise HTTPException(
            status_code=500,
            detail=f"File upload failed: {str(e)}"
        ) from e

    finally:
        await file.close()