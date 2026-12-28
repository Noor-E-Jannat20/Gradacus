from harness import rich_state
IDS = ['standing', 'progress', 'metrics', 'semester', 'deadlines', 'grades', 'quick']
def named_state():
    s = rich_state(); s['profile'] = {'preferredName': 'Ayesha', 'interests': '', 'gradYear': None, 'goals': '', 'onboarding': {'status': 'done', 'updatedAt': '2026-12-01T00:00:00.000Z'}}
    return s
