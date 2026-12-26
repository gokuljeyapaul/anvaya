import type { ChildHere, Circle, PersonId } from '@anvaya/shared'
import { nameIn } from '../../../web/src/flows'
import { useLanguage } from '../copy'
import { Link } from '../../../web-grey/src/router'
import { Puppet } from '../puppets/puppet'

/** Children in a circle, with their parents. They aren't among its people. */
export function CirclesChildren({ circle, items, me }: { circle: Circle; items: ChildHere[]; me: PersonId }) {
  const [{ words: copy, langs }] = useLanguage()
  if (circle.withoutChildren) return null
  const callOf = (parent: ChildHere['parents'][number]) =>
    parent.personId === me ? copy.circle.withYou : (nameIn(circle.members, parent) ?? copy.somebody)
  return (
    <>
      {items.length > 0 && (
        <section className="stack">
          <h2 lang={langs.circle.children}>{copy.circle.children}</h2>
          <ul className="row-of-people">
            {items.map(({ id, name, parents }) => (
              <li key={id} data-step="circle.child">
                <span className="spot">
                  <Puppet figure="child" />
                </span>
                <b>{name}</b>
                {parents.length > 0 && (
                  <span className="small soft">{copy.circle.childWith({ parents: parents.map(callOf) })}</span>
                )}
              </li>
            ))}
          </ul>
        </section>
      )}
      <Link
        to={`/children?circle=${circle.id}`}
        className="word"
        lang={langs.children.open}
        data-step="circle.my-children"
      >
        {copy.children.open}
      </Link>
    </>
  )
}
