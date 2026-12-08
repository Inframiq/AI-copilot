"""The profile's master résumé is deleted from Profile only (the user's rule,
2026-12-08). The Builder's list and the résumé-limit dialog took it out from
under the profile, which then showed "Your uploaded resume was deleted".

Against a real Postgres, like test_resume_limit: the master is read from
career_profiles, which a mock would get wrong.
"""
from unittest.mock import patch

from httpx import ASGITransport, AsyncClient
from sqlalchemy import select, text

from app.db.models import Resume
from app.main import app
from tests.test_resume_limit import USER, Session, _post, _resumes, auth  # noqa: F401 (fixture)


async def _make_master(Session, rid):
    async with Session() as s:
        await s.execute(text("INSERT INTO career_profiles (user_id, master_resume_id) VALUES (:u, :r)"),
                        {"u": USER, "r": rid})
        await s.commit()


async def _delete(rid, query=""):
    with patch("app.routers.resumes._supabase"):
        async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
            return await c.delete(f"/resumes/{rid}{query}", headers=auth())


async def _exists(Session, rid):
    async with Session() as s:
        return (await s.execute(select(Resume.id).where(Resume.id == rid))).first() is not None


async def _master(Session):
    async with Session() as s:
        return (await s.execute(text("SELECT master_resume_id FROM career_profiles WHERE user_id = :u"),
                                {"u": USER})).scalar_one_or_none()


async def test_the_master_resume_cannot_be_deleted_outside_profile(Session):
    ids = await _resumes(Session, 2)
    await _make_master(Session, ids[0])
    r = await _delete(ids[0])
    assert r.status_code == 409
    assert r.json()["detail"]["code"] == "master_resume"
    assert "only be deleted from Profile" in r.json()["detail"]["message"]
    assert await _exists(Session, ids[0])
    assert str(await _master(Session)) == str(ids[0])  # the profile still points at it


async def test_profile_deletes_the_master_and_unlinks_it(Session):
    ids = await _resumes(Session, 2)
    await _make_master(Session, ids[0])
    r = await _delete(ids[0], "?from_profile=true")
    assert r.status_code == 204
    assert not await _exists(Session, ids[0])
    assert await _master(Session) is None


async def test_any_other_resume_is_deleted_from_anywhere(Session):
    ids = await _resumes(Session, 2)
    await _make_master(Session, ids[0])
    assert (await _delete(ids[1])).status_code == 204
    assert not await _exists(Session, ids[1])


async def test_the_list_marks_the_master_resume(Session):
    ids = await _resumes(Session, 3)
    await _make_master(Session, ids[1])
    async with AsyncClient(transport=ASGITransport(app=app), base_url="http://test") as c:
        r = await c.get("/resumes", headers=auth())
    assert r.status_code == 200
    marks = {x["id"]: x["is_master"] for x in r.json()}
    assert marks == {str(ids[0]): False, str(ids[1]): True, str(ids[2]): False}


async def test_the_limit_dialog_never_suggests_the_master_even_when_everything_else_is_in_use(Session):
    from app.db.models import JobDescription

    ids = await _resumes(Session, 5)
    await _make_master(Session, ids[0])  # the oldest
    async with Session() as s:
        for i, rid in enumerate(ids[1:]):
            s.add(JobDescription(user_id=USER, title=f"JD{i}", raw_text="x", tailored_resume_id=rid))
        await s.commit()
    d = (await _post("/resumes", json={"title": "New"})).json()["detail"]
    assert str(ids[0]) not in d["suggested"]
    assert d["suggested"] == [str(ids[1])]  # the oldest that isn't the master
