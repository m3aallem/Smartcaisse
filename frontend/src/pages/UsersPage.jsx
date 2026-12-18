import { useState } from 'react';
import { useSelector } from 'react-redux';
import api, { getErrorMessage } from '../api/axios';
import useFetch from '../hooks/useFetch';
import Loader from '../components/Loader';
import Message from '../components/Message';
import { useT } from '../i18n';

export default function UsersPage() {
  const { data: users, loading, error, refetch } = useFetch('/users');
  const me = useSelector((state) => state.auth.user);
  const t = useT();
  const [feedback, setFeedback] = useState(null);

  const changeRole = async (id, role) => {
    try {
      await api.put(`/users/${id}/role`, { role });
      setFeedback({ variant: 'success', text: t('Rôle mis à jour') });
      refetch();
    } catch (err) {
      setFeedback({ variant: 'error', text: getErrorMessage(err) });
    }
  };

  const remove = async (u) => {
    if (!window.confirm(t('Supprimer le compte de {name} ?', { name: u.name }))) return;
    try {
      await api.delete(`/users/${u._id}`);
      refetch();
    } catch (err) {
      setFeedback({ variant: 'error', text: getErrorMessage(err) });
    }
  };

  return (
    <div>
      <h1>{t('Personnel')}</h1>
      <Message variant={feedback?.variant} onClose={() => setFeedback(null)}>
        {feedback?.text}
      </Message>
      <Message variant="error">{error}</Message>
      {loading ? (
        <Loader />
      ) : (
        <div className="table-wrap">
          <table>
            <thead>
              <tr>
                <th>{t('Nom')}</th>
                <th>{t('Email')}</th>
                <th>{t('Poste')}</th>
                <th>{t('Téléphone')}</th>
                <th>{t('Rôle')}</th>
                <th>{t('Actions')}</th>
              </tr>
            </thead>
            <tbody>
              {users?.map((u) => (
                <tr key={u._id}>
                  <td>{u.name}</td>
                  <td>{u.email}</td>
                  {/* u.profile vient du populate() de la relation 1:1 */}
                  <td>{u.profile?.position ? t(u.profile.position) : '—'}</td>
                  <td>{u.profile?.phone || '—'}</td>
                  <td>
                    <select value={u.role} disabled={u._id === me._id} onChange={(e) => changeRole(u._id, e.target.value)}>
                      <option value="serveur">{t('Serveur')}</option>
                      <option value="admin">{t('Admin')}</option>
                    </select>
                  </td>
                  <td>
                    {u._id !== me._id && (
                      <button className="btn btn-small btn-danger" onClick={() => remove(u)}>{t('Supprimer')}</button>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}
