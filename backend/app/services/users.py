"""User persistence operations."""

from sqlalchemy.orm import Session

from app.db.session import transaction_scope
from app.models import User
from app.schemas.users import UserCreate
from app.utils.security import hash_password


def create_user(session: Session, values: UserCreate) -> User:
    """Create an account in a transaction using a salted password hash."""
    with transaction_scope(session):
        user = User(
            email=values.email,
            password_hash=hash_password(values.password.get_secret_value()),
        )
        session.add(user)
        session.flush()
    return user
