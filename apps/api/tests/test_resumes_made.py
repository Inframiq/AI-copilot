"""The Dashboard's count of résumés made (the user, 2026-12-08): built and
tailored, deleted ones included, uploads not counted, and deletions from
before migration 061 (origin not on record) left out."""
import uuid
from unittest.mock import patch

from httpx import ASGITransport, AsyncClient

from app.db.models import JobDescription, Resume, ResumeDeletionLog
from app.main import app
from tests.test_resume_limit import USER, Session, _post, auth  # noqa: F401 (fixture)


async def _made():
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        r = await c.get("/resumes/made", headers=auth())
    assert r.status_code == 200
    return r.json()


async def _jd(Session):
    async with Session() as s:
        jd = JobDescription(user_id=USER, title="Analyst", raw_text="x")
        s.add(jd)
        await s.commit()
        return jd.id


async def _delete(rid):
    with patch("app.routers.resumes._supabase"):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
            assert (await c.delete(f"/resumes/{rid}", headers=auth())).status_code == 204


async def test_counts_built_and_tailored(Session):
    assert await _made() == {"built": 0, "tailored": 0, "total": 0}
    await _post("/resumes", json={"title": "Mine"})
    jd = await _jd(Session)
    await _post("/resumes", json={"title": "For the job", "jd_id": str(jd)})
    assert await _made() == {"built": 1, "tailored": 1, "total": 2}


async def test_saving_to_the_same_job_again_is_not_another(Session):
    jd = await _jd(Session)
    await _post("/resumes", json={"title": "v1", "jd_id": str(jd)})
    await _post("/resumes", json={"title": "v2", "jd_id": str(jd)})
    assert await _made() == {"built": 0, "tailored": 1, "total": 1}


async def test_deleting_one_does_not_lower_the_count(Session):
    built = (await _post("/resumes", json={"title": "Mine"})).json()["id"]
    jd = await _jd(Session)
    tailored = (await _post("/resumes", json={"title": "Job", "jd_id": str(jd)})).json()["id"]
    await _delete(built)
    await _delete(tailored)
    assert await _made() == {"built": 1, "tailored": 1, "total": 2}


async def test_uploads_old_deletions_and_other_accounts_are_not_counted(Session):
    async with Session() as s:
        s.add(Resume(user_id=USER, title="Upload", content={}, origin="uploaded"))
        s.add(ResumeDeletionLog(resume_id=uuid.uuid4(), user_id=USER, title="", origin=None))
        s.add(ResumeDeletionLog(resume_id=uuid.uuid4(), user_id=USER, title="", origin="uploaded"))
        s.add(Resume(user_id=uuid.uuid4(), title="Theirs", content={}, origin="built"))
        await s.commit()
    assert await _made() == {"built": 0, "tailored": 0, "total": 0}


async def test_the_client_cannot_say_how_a_resume_was_made(Session):
    r = await _post("/resumes", json={"title": "Mine", "origin": "tailored"})
    assert r.status_code == 201
    assert await _made() == {"built": 1, "tailored": 0, "total": 1}
