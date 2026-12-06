from datetime import timedelta
from uuid import UUID
import secrets

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.auth import create_access_token, get_current_active_user, get_password_hash
from app.core.config import settings
from app.db import get_db
from app.models.user import User
from app.schemas import GuestSessionRequest, GuestSessionResponse, UserProfile

router = APIRouter()


@router.post("/guest", response_model=GuestSessionResponse)
def guest_session(payload: GuestSessionRequest, db: Session = Depends(get_db)):
    guest_id = str(UUID(payload.guest_id))
    email = f"guest-{guest_id}@workspace.contractiq.local"
    user = db.query(User).filter(User.email == email).first()
    if user is None:
        user = User(
            full_name="Guest workspace",
            email=email,
            hashed_password=get_password_hash(secrets.token_urlsafe(32)),
        )
        db.add(user)
        db.commit()
        db.refresh(user)

    access_token = create_access_token(user.email, timedelta(minutes=settings.ACCESS_TOKEN_EXPIRE_MINUTES))
    profile = UserProfile.model_validate(user, from_attributes=True)
    return GuestSessionResponse(access_token=access_token, user=profile, guest_id=guest_id)


@router.get("/me", response_model=UserProfile)
def me(current_user: User = Depends(get_current_active_user)):
    return UserProfile.model_validate(current_user, from_attributes=True)

